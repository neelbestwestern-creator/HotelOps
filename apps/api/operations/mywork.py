from django.db.models import Q, Value
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView
from core.permissions import membership_for
from .models import Assignment, RoomJob, WorkItem, Expense, ChargebackCase, TrainingAssignment
from .collaboration import leave_rows


class MyWorkItem(serializers.Serializer):
    id = serializers.IntegerField()
    title = serializers.CharField()
    status = serializers.CharField()
    due = serializers.CharField(allow_null=True)


class MyWorkGroup(serializers.Serializer):
    key = serializers.CharField()
    section = serializers.CharField()
    count = serializers.IntegerField()
    items = MyWorkItem(many=True)


class MyWorkView(APIView):
    @extend_schema(responses=MyWorkGroup(many=True))
    def get(self, request, property_id):
        member = membership_for(request.user, property_id)
        groups = []

        def add(key, section, rows, title, due):
            groups.append(
                {
                    "key": key,
                    "section": section,
                    "count": rows.count(),
                    "items": [
                        {
                            "id": row.pk,
                            "title": title(row),
                            "status": row.status,
                            "due": str(due(row)) if due(row) else None,
                        }
                        for row in rows[:25]
                    ],
                }
            )

        assignments = (
            Assignment.objects.filter(property=member.property).select_related("template").order_by("due_at", "pk")
        )
        add(
            "myTraining",
            "playbook",
            TrainingAssignment.objects.filter(
                course__property=member.property, assignee=request.user, completed_at=None
            )
            .select_related("course")
            .annotate(status=Value("assigned"))
            .order_by("due_date", "pk"),
            lambda r: r.course.title_es if request.user.language == "es" else r.course.title_en,
            lambda r: r.due_date,
        )
        add(
            "myChecklists",
            "checklists",
            assignments.filter(assignee=request.user, status__in=["draft", "returned"]),
            lambda r: r.template.title_es if request.user.language == "es" else r.template.title_en,
            lambda r: r.due_at,
        )
        work = WorkItem.objects.filter(property=member.property).order_by("due_date", "pk")
        add(
            "myTasks",
            "work",
            work.filter(assignee=request.user).exclude(status__in=["closed", "cancelled"]),
            lambda r: r.title,
            lambda r: r.due_date,
        )
        rooms = RoomJob.objects.filter(property=member.property).select_related("room").order_by("business_date", "pk")
        add(
            "myRooms",
            "housekeeping",
            rooms.filter(assignee=request.user).exclude(status="complete"),
            lambda r: r.room.number if r.room else r.kind,
            lambda r: r.business_date,
        )
        add(
            "myCases",
            "chargebacks",
            ChargebackCase.objects.filter(property=member.property, assignee=request.user)
            .exclude(status="closed")
            .order_by("deadline", "pk"),
            lambda r: r.case_reference,
            lambda r: r.deadline,
        )
        expenses = Expense.objects.filter(property=member.property).order_by("business_date", "pk")
        add(
            "myExpenses",
            "finance",
            expenses.filter(submitted_by=request.user, status__in=["draft", "rejected"]),
            lambda r: r.description,
            lambda r: r.business_date,
        )
        leave = leave_rows(member).prefetch_related(None).order_by("start_date", "pk")
        add(
            "myLeave",
            "timeoff",
            leave.filter(requester=request.user, status__in=["pending", "reviewed", "approved"]),
            lambda r: str(r.start_date) + " / " + str(r.end_date),
            lambda r: r.start_date,
        )
        if member.role in ["gm", "supervisor"]:
            scoped = assignments if member.role == "gm" else assignments.filter(template__department=member.department)
            add(
                "checklistReviews",
                "checklists",
                scoped.filter(status__in=["submitted", "reviewed"] if member.role == "gm" else ["submitted"]),
                lambda r: r.template.title_es if request.user.language == "es" else r.template.title_en,
                lambda r: r.due_at,
            )
            scoped_work = work if member.role == "gm" else work.filter(department=member.department)
            add(
                "taskReviews",
                "work",
                scoped_work.filter(Q(status="verification") | Q(status="open", assignee=None)),
                lambda r: r.title,
                lambda r: r.due_date,
            )
            add(
                "leaveReviews",
                "timeoff",
                leave.exclude(requester=request.user).filter(
                    status__in=["pending", "reviewed"] if member.role == "gm" else ["pending"]
                ),
                lambda r: r.requester.username,
                lambda r: r.start_date,
            )
            if member.role == "gm" or member.department == "housekeeping":
                add(
                    "roomReviews",
                    "housekeeping",
                    rooms.filter(status="inspection"),
                    lambda r: r.room.number if r.room else r.kind,
                    lambda r: r.business_date,
                )
            if member.role == "gm" or member.department == "accounting":
                add(
                    "expenseReviews",
                    "finance",
                    expenses.exclude(submitted_by=request.user).filter(
                        status__in=["submitted", "reviewed"] if member.role == "gm" else ["submitted"]
                    ),
                    lambda r: r.description,
                    lambda r: r.business_date,
                )
        return Response(MyWorkGroup(groups, many=True).data)
