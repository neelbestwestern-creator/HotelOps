import { useEffect, useMemo, useState, useRef } from "react";
import {
  Alert,
  AppBar,
  Box,
  Button,
  Card,
  CardContent,
  CircularProgress,
  Container,
  CssBaseline,
  FormControl,
  IconButton,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  TextField,
  ThemeProvider,
  Toolbar,
  Typography,
  createTheme,
} from "@mui/material";
import Apartment from "@mui/icons-material/Apartment";
import DarkModeOutlined from "@mui/icons-material/DarkModeOutlined";
import LogoutOutlined from "@mui/icons-material/LogoutOutlined";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { ApiError, auth, get, type Me, type Property } from "./api";
import { Team, Audit, PasswordForm } from "./Team";
import { Checklists, Handover } from "./Checklists";
import { Inventory } from "./Inventory";
import { Housekeeping, WorkQueue } from "./Work";
import { Finance, Chargebacks } from "./Finance";
import { Integrations } from "./Integrations";
import { Reports, Revenue, Events } from "./Reporting";
import { Overview, Reminders, Jobs, LinenInventory } from "./Dashboard";
import { Policies } from "./Policies";

function Login() {
  const { t } = useTranslation();
  const client = useQueryClient();
  const schema = z.object({
    username: z.string().trim().min(1, t("required")),
    password: z.string().min(1, t("required")),
  });
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema) });
  const mutation = useMutation({
    mutationFn: (data: z.infer<typeof schema>) => auth("login", data),
    onSuccess: () => client.invalidateQueries({ queryKey: ["me"] }),
  });
  return (
    <Container maxWidth="lg" sx={{ py: { xs: 5, md: 12 } }}>
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" },
          gap: 8,
          alignItems: "center",
        }}
      >
        <Box>
          <Typography variant="overline" color="text.secondary">
            HOTEL OPERATIONS
          </Typography>
          <Typography
            variant="h2"
            sx={{ fontFamily: "Georgia, serif", maxWidth: 530, my: 3 }}
          >
            {t("tagline")}
          </Typography>
          <Typography variant="h6" color="text.secondary">
            {t("intro")}
          </Typography>
        </Box>
        <Card sx={{ p: { xs: 1, md: 3 }, borderTop: "4px solid #b79b62" }}>
          <CardContent>
            <Typography variant="h4" gutterBottom>
              {t("welcome")}
            </Typography>
            <Typography color="text.secondary" sx={{ mb: 4 }}>
              {t("loginHelp")}
            </Typography>
            <Stack
              component="form"
              spacing={3}
              onSubmit={handleSubmit((data) => mutation.mutate(data))}
            >
              {mutation.isError && (
                <Alert severity="error">{t("loginError")}</Alert>
              )}
              <TextField
                label={t("username")}
                autoComplete="username"
                {...register("username")}
                error={!!errors.username}
                helperText={errors.username?.message}
              />
              <TextField
                label={t("password")}
                type="password"
                autoComplete="current-password"
                {...register("password")}
                error={!!errors.password}
                helperText={errors.password?.message}
              />
              <Button
                type="submit"
                variant="contained"
                size="large"
                disabled={mutation.isPending}
              >
                {t("signIn")}
              </Button>
            </Stack>
          </CardContent>
        </Card>
      </Box>
    </Container>
  );
}

function Workspace({ me }: { me: Me }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [section, setSection] = useState(
    me.properties.some((p) => p.role === "gm") ? "overview" : "checklists",
  );
  const [params, setParams] = useSearchParams();
  const requested = params.get("property");
  const selected =
    me.properties.find((p) => p.id === requested) ?? me.properties[0];
  const property = useQuery({
    queryKey: ["property", selected?.id],
    queryFn: ({ signal }) =>
      get<Property>(`properties/${selected!.id}/`, true, signal),
    enabled: !!selected,
  });
  const logout = useMutation({
    mutationFn: () => auth("logout"),
    onSuccess: async () => {
      await client.cancelQueries();
      client.clear();
      window.location.assign("/");
    },
  });
  return (
    <Container maxWidth="lg" sx={{ py: 5 }}>
      <Stack
        direction={{ xs: "column", md: "row" }}
        spacing={3}
        justifyContent="space-between"
        sx={{ mb: 5 }}
      >
        <Box>
          <Typography variant="overline" color="text.secondary">
            {t("workspace")}
          </Typography>
          <Typography variant="h4">
            {selected?.role === "gm" ? t("portfolio") : t("checklists")}
          </Typography>
          <Typography color="text.secondary" sx={{ mt: 1 }}>
            {me.username}
          </Typography>
        </Box>
        <Stack direction="row" spacing={2} alignItems="center">
          {!!selected && (
            <FormControl sx={{ minWidth: 220 }}>
              <InputLabel id="property-label">{t("property")}</InputLabel>
              <Select
                labelId="property-label"
                label={t("property")}
                value={selected.id}
                onChange={(event) => {
                  setParams({ property: event.target.value });
                  setSection(
                    me.properties.find((p) => p.id === event.target.value)
                      ?.role === "gm"
                      ? "overview"
                      : "checklists",
                  );
                }}
              >
                {me.properties.map((p) => (
                  <MenuItem key={p.id} value={p.id}>
                    {p.code} · {p.name}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          )}
          <Button
            startIcon={<LogoutOutlined />}
            onClick={() => logout.mutate()}
            disabled={logout.isPending}
          >
            {t("signOut")}
          </Button>
        </Stack>
      </Stack>
      {logout.isError && (
        <Alert severity="error" sx={{ mb: 3 }}>
          {t("logoutError")}
        </Alert>
      )}
      {!selected ? (
        <Alert severity="info">{t("noProperty")}</Alert>
      ) : property.isPending ? (
        <CircularProgress aria-label={t("loading")} />
      ) : property.isError ? (
        <Alert
          severity="error"
          action={
            <Button onClick={() => void property.refetch()}>
              {t("retry")}
            </Button>
          }
        >
          {t("unavailable")}
        </Alert>
      ) : (
        <>
          <Typography variant="h5">{property.data.name}</Typography>
          <Typography color="text.secondary">
            {t(property.data.role)} · {t(property.data.department)}
          </Typography>
          <Stack direction="row" spacing={2}>
            {property.data.permissions.map((permission) => (
              <Typography variant="caption" key={permission}>
                {t(permission)}
              </Typography>
            ))}
          </Stack>
          <Stack
            direction="row"
            spacing={2}
            useFlexGap
            sx={{ mt: 3, flexWrap: "wrap" }}
          >
            <Button onClick={() => setSection("notifications")}>
              {t("notifications")}
            </Button>
            <Button onClick={() => setSection("policies")}>
              {t("propertyRules")}
            </Button>
            {(property.data.role === "gm" ||
              ["housekeeping", "laundry"].includes(
                property.data.department,
              )) && (
              <Button onClick={() => setSection("linen")}>{t("linen")}</Button>
            )}
            <Button onClick={() => setSection("finance")}>
              {t("finance")}
            </Button>
            <Button onClick={() => setSection("chargebacks")}>
              {t("chargebacks")}
            </Button>
            <Button onClick={() => setSection("housekeeping")}>
              {t("housekeeping")}
            </Button>
            <Button onClick={() => setSection("work")}>{t("work")}</Button>
            <Button onClick={() => setSection("events")}>{t("events")}</Button>
            {(property.data.role === "gm" ||
              ["front_desk", "night_audit"].includes(
                property.data.department,
              )) && (
              <Button onClick={() => setSection("inventory")}>
                {t("inventory")}
              </Button>
            )}
            <Button onClick={() => setSection("checklists")}>
              {t("checklists")}
            </Button>
            <Button onClick={() => setSection("handover")}>
              {t("handover")}
            </Button>
            <Button onClick={() => setSection("password")}>
              {t("changePassword")}
            </Button>
            {property.data.permissions.includes("manage_team") && (
              <>
                <Button onClick={() => setSection("overview")}>
                  {t("overview")}
                </Button>
                <Button onClick={() => setSection("jobs")}>{t("jobs")}</Button>
                <Button onClick={() => setSection("reports")}>
                  {t("reports")}
                </Button>
                <Button onClick={() => setSection("revenue")}>
                  {t("revenue")}
                </Button>
                <Button onClick={() => setSection("integrations")}>
                  {t("integrations")}
                </Button>
                <Button onClick={() => setSection("team")}>{t("team")}</Button>
                <Button onClick={() => setSection("audit")}>
                  {t("audit")}
                </Button>
              </>
            )}
          </Stack>
          {section === "password" && <PasswordForm />}
          {section === "policies" && (
            <Policies
              key={selected.id}
              property={selected.id}
              gm={property.data.role === "gm"}
            />
          )}
          {section === "overview" && property.data.role === "gm" && (
            <Overview key={selected.id} property={selected.id} />
          )}
          {section === "jobs" && property.data.role === "gm" && (
            <Jobs key={selected.id} property={selected.id} />
          )}
          {section === "notifications" && (
            <Reminders key={selected.id} property={selected.id} />
          )}
          {section === "linen" &&
            (property.data.role === "gm" ||
              ["housekeeping", "laundry"].includes(
                property.data.department,
              )) && (
              <LinenInventory
                key={selected.id}
                property={selected.id}
                role={property.data.role}
              />
            )}
          {section === "reports" && property.data.role === "gm" && (
            <Reports
              key={selected.id}
              property={selected.id}
              properties={me.properties}
            />
          )}
          {section === "revenue" && property.data.role === "gm" && (
            <Revenue key={selected.id} property={selected.id} />
          )}
          {section === "events" && (
            <Events
              key={selected.id}
              property={selected.id}
              gm={property.data.role === "gm"}
            />
          )}
          {section === "integrations" && property.data.role === "gm" && (
            <Integrations key={selected.id} property={selected.id} />
          )}
          {section === "housekeeping" && (
            <Housekeeping
              key={selected.id}
              property={selected.id}
              role={property.data.role}
              department={property.data.department}
              user={me.id}
            />
          )}
          {section === "work" && (
            <WorkQueue
              key={selected.id}
              property={selected.id}
              role={property.data.role}
              department={property.data.department}
              user={me.id}
            />
          )}
          {section === "inventory" &&
            (property.data.role === "gm" ||
              ["front_desk", "night_audit"].includes(
                property.data.department,
              )) && (
              <Inventory
                key={selected.id}
                property={selected.id}
                gm={property.data.role === "gm"}
              />
            )}
          {section === "finance" && (
            <Finance
              key={selected.id}
              property={selected.id}
              role={property.data.role}
              department={property.data.department}
              userId={me.id}
            />
          )}
          {section === "chargebacks" && (
            <Chargebacks
              key={selected.id}
              property={selected.id}
              role={property.data.role}
            />
          )}
          {section === "checklists" && (
            <Checklists
              key={selected.id}
              property={selected.id}
              username={me.username}
              role={property.data.role}
            />
          )}
          {section === "handover" && (
            <Handover key={selected.id} property={selected.id} />
          )}
          {section === "team" &&
            property.data.permissions.includes("manage_team") && (
              <Team
                key={selected.id}
                property={selected.id}
                properties={me.properties}
              />
            )}
          {section === "audit" &&
            property.data.permissions.includes("manage_team") && (
              <Audit key={selected.id} property={selected.id} />
            )}
        </>
      )}
    </Container>
  );
}

export default function App() {
  const { t, i18n } = useTranslation();
  const [dark, setDark] = useState(false);
  useEffect(() => {
    document.documentElement.lang = i18n.language;
  }, [i18n.language]);
  const theme = useMemo(
    () =>
      createTheme({
        palette: {
          mode: dark ? "dark" : "light",
          primary: { main: dark ? "#cfb77c" : "#19364d" },
          background: {
            default: dark ? "#101c29" : "#f5f4ef",
            paper: dark ? "#192a3b" : "#fff",
          },
        },
        typography: {
          fontFamily: "Inter, Segoe UI, Arial, sans-serif",
          button: { textTransform: "none", fontWeight: 600 },
        },
        shape: { borderRadius: 12 },
        components: {
          MuiCard: { defaultProps: { variant: "outlined" } },
          MuiButton: { defaultProps: { disableElevation: true } },
        },
      }),
    [dark],
  );
  const me = useQuery({
    queryKey: ["me"],
    queryFn: ({ signal }) => get<Me>("me/", true, signal),
    refetchInterval: 60000,
  });
  const languageUser = useRef<string | null>(null);
  useEffect(() => {
    if (me.data?.username && languageUser.current !== me.data.username) {
      languageUser.current = me.data.username;
      if (me.data.language) void i18n.changeLanguage(me.data.language);
    }
  }, [me.data?.username, me.data?.language, i18n]);
  const signedOut =
    me.error instanceof ApiError && [401, 403].includes(me.error.status);
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <AppBar position="static" elevation={0} sx={{ bgcolor: "#13283e" }}>
        <Toolbar sx={{ gap: 2, py: 1 }}>
          <Apartment sx={{ color: "#cfb77c" }} />
          <Typography variant="h6" sx={{ flexGrow: 1, letterSpacing: 1 }}>
            HotelOps<span style={{ color: "#cfb77c" }}>.</span>
          </Typography>
          <Select
            size="small"
            value={i18n.language}
            onChange={(e) => void i18n.changeLanguage(e.target.value)}
            inputProps={{ "aria-label": t("language") }}
            sx={{ color: "white", "& .MuiSvgIcon-root": { color: "white" } }}
          >
            <MenuItem value="en">English</MenuItem>
            <MenuItem value="es">Español</MenuItem>
          </Select>
          <IconButton
            aria-label={t("theme")}
            sx={{ color: "white" }}
            onClick={() => setDark(!dark)}
          >
            <DarkModeOutlined />
          </IconButton>
        </Toolbar>
      </AppBar>
      <Box component="main" sx={{ minHeight: "calc(100vh - 160px)" }}>
        {me.isPending ? (
          <Box sx={{ p: 8, textAlign: "center" }}>
            <CircularProgress aria-label={t("loading")} />
          </Box>
        ) : signedOut ? (
          <Login />
        ) : me.isError ? (
          <Container sx={{ py: 5 }}>
            <Alert
              severity="error"
              action={
                <Button onClick={() => void me.refetch()}>{t("retry")}</Button>
              }
            >
              {t("unavailable")}
            </Alert>
          </Container>
        ) : me.data.must_change_password ? (
          <Container>
            <PasswordForm />
          </Container>
        ) : (
          <Workspace me={me.data} />
        )}
      </Box>
      <Box
        component="footer"
        sx={{ px: 3, py: 3, borderTop: 1, borderColor: "divider" }}
      >
        <Typography variant="body2" color="text.secondary" textAlign="center">
          HotelOps · {t("security")}
        </Typography>
      </Box>
    </ThemeProvider>
  );
}
