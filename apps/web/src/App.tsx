import { PropertyCalendar, PropertyLibrary } from "./WorkspaceTools";
import { Playbook } from "./Playbook";
import { HomePanel } from "./HomePanel";
import { Discussions, MyWork, TimeOff } from "./Collaboration";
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
import { WorkspaceNav, workspaceGroups } from "./WorkspaceNav";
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
  const [params, setParams] = useSearchParams();
  const requested = params.get("property");
  const selected =
    me.properties.find((p) => p.id === requested) ?? me.properties[0];
  const defaultSection = selected?.role === "gm" ? "overview" : "checklists";
  const destinations = selected
    ? workspaceGroups(selected).flatMap((group) => group.items)
    : [];
  const requestedSection = params.get("section") ?? defaultSection;
  const section =
    destinations.some(([id]) => id === requestedSection) ||
    requestedSection === "home" ||
    (requestedSection === "overview" && selected?.role === "gm")
      ? requestedSection
      : defaultSection;
  const setSection = (next: string) => {
    if (selected) setParams({ property: selected.id, section: next });
  };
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
    <Container
      maxWidth={false}
      sx={{ py: { xs: 2, md: 3 }, px: { xs: 2, md: 3 } }}
    >
      <Stack
        direction={{ xs: "column", md: "row" }}
        spacing={3}
        justifyContent="space-between"
        sx={{
          mb: 3,
          p: { xs: 2, md: 2 },
          bgcolor: "background.paper",
          border: 1,
          borderColor: "divider",
          borderRadius: "16px",
        }}
      >
        <Box>
          <Typography variant="overline" color="text.secondary">
            {t("workspace")}
          </Typography>
          <Typography
            variant="h4"
            component="h1"
            sx={{ fontSize: { xs: "1.5rem", md: "1.85rem" }, fontWeight: 700 }}
          >
            {selected?.name ?? t("workspace")}
          </Typography>
          <Typography color="text.secondary" sx={{ mt: 1 }}>
            {me.username} &middot; {selected ? t(selected.role) : ""}
          </Typography>
        </Box>
        <Stack
          direction={{ xs: "column", sm: "row" }}
          spacing={1}
          alignItems={{ xs: "stretch", sm: "center" }}
          sx={{ minWidth: 0 }}
        >
          {!!selected && (
            <FormControl
              size="small"
              sx={{ minWidth: { sm: 230 }, maxWidth: { sm: 360 } }}
            >
              <InputLabel id="property-label">{t("property")}</InputLabel>
              <Select
                labelId="property-label"
                label={t("property")}
                value={selected.id}
                onChange={(event) => {
                  setParams({ property: event.target.value });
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
          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: {
                xs: "minmax(0, 1fr)",
                md: "190px minmax(0, 1fr)",
              },
              gap: 0,
              alignItems: "start",
              bgcolor: "#102238",
              borderRadius: "18px",
              border: 1,
              borderColor: "divider",
            }}
          >
            <WorkspaceNav
              key={`nav-${selected.id}-${section}`}
              property={property.data}
              section={section}
              onSelect={setSection}
            />
            <Box
              key={`${selected.id}-${section}`}
              sx={{
                minWidth: 0,
                minHeight: 650,
                p: { xs: 2, lg: 3 },
                bgcolor: "background.paper",
                borderRadius: { xs: "0 0 16px 16px", md: "0 16px 16px 0" },
                "& > :first-of-type": { mt: 0 },
              }}
            >
              {!["home", "overview"].includes(section) && (
                <Stack
                  direction="row"
                  spacing={1}
                  alignItems="center"
                  sx={{ mb: 2 }}
                >
                  <Button
                    size="small"
                    onClick={() =>
                      setSection(
                        property.data.role === "gm" ? "overview" : "home",
                      )
                    }
                  >
                    {t("navBackHome")}
                  </Button>
                  <Typography color="text.secondary" variant="body2">
                    /{" "}
                    {t(
                      destinations.find(([id]) => id === section)?.[1] ??
                        section,
                    )}
                  </Typography>
                </Stack>
              )}
              {section === "checklists" && (
                <Typography variant="h5">{t("checklists")}</Typography>
              )}
              {section === "quality" && (
                <>
                  <Typography variant="h5">{t("qualityWalks")}</Typography>
                  <Checklists
                    key={`${selected.id}-quality`}
                    quality
                    property={selected.id}
                    username={me.username}
                    role={property.data.role}
                  />
                </>
              )}
              {section === "discussions" && (
                <Discussions property={property.data} onNavigate={setSection} />
              )}
              {section === "mywork" && (
                <MyWork property={selected.id} onNavigate={setSection} />
              )}
              {section === "timeoff" && (
                <TimeOff property={property.data} user={me.id} />
              )}
              {section === "calendar" && (
                <PropertyCalendar property={property.data} />
              )}
              {section === "library" && (
                <PropertyLibrary property={property.data} />
              )}
              {section === "playbook" && (
                <Playbook property={property.data} user={me.id} />
              )}
              {section === "password" && <PasswordForm />}
              {section === "policies" && (
                <Policies
                  key={selected.id}
                  property={selected.id}
                  gm={property.data.role === "gm"}
                />
              )}
              {section === "home" && (
                <HomePanel property={selected.id} onNavigate={setSection} />
              )}
              {section === "overview" && property.data.role === "gm" && (
                <Stack spacing={3}>
                  <HomePanel property={selected.id} onNavigate={setSection} />
                  <Overview key={selected.id} property={selected.id} />
                </Stack>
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
            </Box>
          </Box>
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
            default: dark ? "#101c29" : "#f3f6f9",
            paper: dark ? "#192a3b" : "#fff",
          },
        },
        typography: {
          fontFamily: "Inter, Segoe UI, Arial, sans-serif",
          button: { textTransform: "none", fontWeight: 600 },
          h5: { fontWeight: 700, fontSize: "1.35rem" },
          h6: { fontWeight: 650 },
        },
        shape: { borderRadius: 12 },
        components: {
          MuiCssBaseline: {
            styleOverrides: {
              "*": {
                scrollbarWidth: "thin",
                scrollbarColor: dark ? "#688299 #192a3b" : "#98a9b8 #edf2f6",
              },
              "*::-webkit-scrollbar": { width: 6, height: 6 },
              "*::-webkit-scrollbar-thumb": {
                backgroundColor: dark ? "#688299" : "#98a9b8",
                borderRadius: 8,
              },
              "*::-webkit-scrollbar-track": { backgroundColor: "transparent" },
            },
          },
          MuiTypography: {
            defaultProps: {
              variantMapping: {
                h1: "h1",
                h2: "h2",
                h3: "h2",
                h4: "h2",
                h5: "h2",
                h6: "h3",
              },
            },
          },
          MuiCard: {
            defaultProps: { variant: "outlined" },
            styleOverrides: {
              root: {
                backgroundImage: "none",
                boxShadow: dark ? "none" : "0 4px 20px rgba(19,40,62,.035)",
              },
            },
          },
          MuiTableCell: {
            styleOverrides: {
              head: {
                fontWeight: 700,
                backgroundColor: dark ? "#203447" : "#f4f7fa",
              },
            },
          },
          MuiButton: {
            defaultProps: { disableElevation: true },
            styleOverrides: { root: { minHeight: 42, borderRadius: 8 } },
          },
          MuiOutlinedInput: {
            styleOverrides: {
              root: { backgroundColor: dark ? "#192a3b" : "#fff" },
            },
          },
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
          <Typography
            variant="h6"
            component="span"
            sx={{ flexGrow: 1, letterSpacing: 1 }}
          >
            HotelOps<span style={{ color: "#cfb77c" }}>.</span>
          </Typography>
          <Select
            size="small"
            value={i18n.language}
            onChange={(e) => void i18n.changeLanguage(e.target.value)}
            inputProps={{ "aria-label": t("language") }}
            sx={{
              color: "white",
              bgcolor: "transparent",
              "& .MuiSvgIcon-root": { color: "white" },
              "& .MuiOutlinedInput-notchedOutline": { borderColor: "#607287" },
            }}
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
