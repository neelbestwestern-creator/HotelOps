"""100 synthetic accounts: actual cookie JWT/CSRF, reads, checklist writes and isolation probes."""

import os
import time
from itertools import count
from locust import HttpUser, between, task, events
from locust.exception import StopUser

identities = count()
ready_users = set()
steady_started = None
isolation_breaches = set()


class HotelUser(HttpUser):
    wait_time = between(1, 3)

    def on_start(self):
        index = next(identities)
        if index >= 100:
            raise StopUser()
        self.index = index
        token = self.client.get("/api/v1/auth/csrf/", name="csrf").json()["csrfToken"]
        self.headers = {"X-CSRFToken": token}
        response = self.client.post(
            "/api/v1/auth/login/",
            json={"username": f"load-{index:03}", "password": os.environ["ACCEPTANCE_PASSWORD"]},
            headers=self.headers,
            name="login (hashing)",
        )
        if response.status_code != 204:
            raise StopUser()
        # Django rotates CSRF at login. Match the browser's post-login token retrieval.
        self.headers = {
            "X-CSRFToken": self.client.get("/api/v1/auth/csrf/", name="csrf after login").json()["csrfToken"]
        }
        me = self.client.get("/api/v1/me/", name="me").json()
        self.property = me["properties"][0]["id"]
        self.base = f"/api/v1/properties/{self.property}/"
        self.last_refresh = time.monotonic()
        assignment = next(
            row
            for row in self.client.get(self.base + "checklists/", name="checklists").json()["results"]
            if row["assignee_id"] == me["id"]
        )
        self.assignment = assignment["id"]
        self.version = assignment["version"]
        preflight = self.client.patch(
            self.base + f"checklists/{self.assignment}/",
            json={"version": self.version, "answers": {}},
            headers=self.headers,
            name="write preflight",
        )
        if preflight.status_code != 200:
            raise StopUser()
        self.version = preflight.json()["version"]
        # Seed uses two fixed properties; this is deliberately an unauthorized UUID.
        self.forbidden = "00000000-0000-0000-0000-000000000000"
        ready_users.add(index)
        if len(ready_users) == 100:
            global steady_started
            steady_started = time.monotonic()
            self.environment.stats.reset_all()
            print("All 100 authenticated users ready. Starting steady-state measurement.")

    def on_stop(self):
        if hasattr(self, "headers"):
            self.client.post("/api/v1/auth/logout/", headers=self.headers, name="logout")

    def refresh(self):
        if time.monotonic() - self.last_refresh > 240:
            response = self.client.post("/api/v1/auth/refresh/", headers=self.headers, name="refresh")
            if response.status_code != 204:
                ready_users.discard(self.index)
                raise StopUser()
            self.last_refresh = time.monotonic()

    @task(5)
    def reads(self):
        self.refresh()
        self.client.get(self.base + "rooms/", name="rooms")
        self.client.get(self.base + "summary/", name="summary")
        if self.index < 5:
            self.client.get(self.base + "team/?page=1", name="team pagination")

    @task(2)
    def save_progress(self):
        self.refresh()
        response = self.client.patch(
            self.base + f"checklists/{self.assignment}/",
            json={
                "version": self.version,
                "answers": {"inspect": {"state": "done", "reason": "Synthetic benchmark", "evidence_ids": []}},
            },
            headers=self.headers,
            name="save checklist",
        )
        if response.status_code == 200:
            self.version = response.json()["version"]

    @task(1)
    def isolation(self):
        self.refresh()
        with self.client.get(
            f"/api/v1/properties/{self.forbidden}/rooms/", name="isolation (expected denial)", catch_response=True
        ) as response:
            if response.status_code in [403, 404]:
                response.success()
            else:
                if 200 <= response.status_code < 400:
                    isolation_breaches.add(self.index)
                response.failure("Property isolation did not deny access")


@events.quitting.add_listener
def assess(environment, **kwargs):
    failures = []
    if isolation_breaches:
        failures.append("Unauthorized property request returned a successful response")
    stats = environment.stats
    if stats.total.fail_ratio >= 0.01:
        failures.append("Unexpected error rate >= 1%")
    for (name, method), entry in stats.entries.items():
        if name in ["rooms", "summary", "team pagination"] and entry.get_response_time_percentile(0.95) >= 500:
            failures.append(f"{name}: read p95 >= 500ms")
        if name == "save checklist" and entry.get_response_time_percentile(0.95) >= 1000:
            failures.append("Checklist write p95 >= 1000ms")
    if len(ready_users) != 100 or steady_started is None or time.monotonic() - steady_started < 900:
        failures.append("Fewer than 100 authenticated users or less than 15 minutes of steady-state measurement")
    if failures:
        print("CAPACITY GATE FAILED: " + "; ".join(failures))
        environment.process_exit_code = 1
