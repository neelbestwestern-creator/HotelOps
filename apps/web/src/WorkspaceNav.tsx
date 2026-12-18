import { useState } from "react";
import {
  Box,
  Button,
  Typography,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  ListSubheader,
} from "@mui/material";
import ExpandMore from "@mui/icons-material/ExpandMore";
import DashboardOutlined from "@mui/icons-material/DashboardOutlined";
import { useTranslation } from "react-i18next";
import type { Property } from "./api";
import i18n from "./i18n";

const en = {
  navDaily: "Daily work",
  navProperty: "Operations",
  navPeople: "People & knowledge",
  navFinance: "Finance & insights",
  navSystem: "Administration",
  navAccount: "Account",
  navigation: "Workspace navigation",
  navBackHome: "Back to home",
  navMenu: "Sections",
};
const es: typeof en = {
  navDaily: "Trabajo diario",
  navProperty: "Operaciones",
  navPeople: "Equipo y recursos",
  navFinance: "Finanzas e informes",
  navSystem: "Administración",
  navAccount: "Cuenta",
  navigation: "Navegación",
  navBackHome: "Volver al inicio",
  navMenu: "Secciones",
};
Object.entries({ en, es }).forEach(([language, labels]) =>
  i18n.addResourceBundle(language, "translation", labels, true, true),
);

export function workspaceGroups(property: Property) {
  const gm = property.role === "gm";
  const manage = property.permissions.includes("manage_team");
  return [
    {
      title: "navDaily",
      items: [
        ["mywork", "opsMyWork"],
        ["calendar", "wsCalendar"],
        ["checklists", "checklists"],
        ["handover", "handover"],
        ["notifications", "notifications"],
      ],
    },
    {
      title: "navProperty",
      items: [
        ["housekeeping", "housekeeping"],
        ["work", "work"],
        ["quality", "qualityWalks"],
        ...(gm || ["front_desk", "night_audit"].includes(property.department)
          ? [["inventory", "inventory"]]
          : []),
        ...(gm || ["housekeeping", "laundry"].includes(property.department)
          ? [["linen", "linen"]]
          : []),
      ],
    },
    {
      title: "navPeople",
      items: [
        ["discussions", "opsDiscussions"],
        ["library", "wsLibrary"],
        ["playbook", "pbTitle"],
        ["timeoff", "opsTimeOff"],
        ["policies", "propertyRules"],
        ...(manage ? [["team", "team"]] : []),
      ],
    },
    {
      title: "navFinance",
      items: [
        ["finance", "finance"],
        ["chargebacks", "chargebacks"],
        ["events", "events"],
        ...(gm
          ? [
              ["reports", "reports"],
              ["revenue", "revenue"],
            ]
          : []),
      ],
    },
    {
      title: "navSystem",
      items: [
        ...(gm
          ? [
              ["integrations", "integrations"],
              ["jobs", "jobs"],
            ]
          : []),
        ...(manage ? [["audit", "audit"]] : []),
      ],
    },
    { title: "navAccount", items: [["password", "changePassword"]] },
  ].filter((group) => group.items.length > 0);
}

export function WorkspaceNav({
  property,
  section,
  onSelect,
}: {
  property: Property;
  section: string;
  onSelect: (section: string) => void;
}) {
  const { t } = useTranslation();
  const groups = workspaceGroups(property);
  const active =
    groups.find((group) => group.items.some(([id]) => id === section))?.title ??
    "navDaily";
  const [expanded, setExpanded] = useState<string | null>(active);
  const home = property.role === "gm" ? "overview" : "home";
  return (
    <Box
      component="nav"
      aria-label={t("navigation")}
      sx={{
        bgcolor: "#102238",
        color: "#e3edf6",
        p: 1,
        width: { xs: "100%", md: 190 },
        boxSizing: "border-box",
        alignSelf: "start",
        position: { md: "sticky" },
        top: 12,
        maxHeight: { md: "calc(100dvh - 24px)" },
        overflowY: "auto",
        borderRadius: { xs: "16px 16px 0 0", md: "16px 0 0 16px" },
        scrollbarColor: "#638198 #102238",
      }}
    >
      <FormControl
        fullWidth
        size="small"
        sx={{
          display: { xs: "flex", md: "none" },
          bgcolor: "background.paper",
          borderRadius: 2,
        }}
      >
        <InputLabel id="workspace-section-label">{t("navMenu")}</InputLabel>
        <Select
          labelId="workspace-section-label"
          label={t("navMenu")}
          value={section === "home" || section === "overview" ? home : section}
          onChange={(event) => onSelect(event.target.value)}
        >
          <MenuItem value={home}>
            {t(property.role === "gm" ? "overview" : "homeHub")}
          </MenuItem>
          {groups.flatMap((group) => [
            <ListSubheader key={group.title}>{t(group.title)}</ListSubheader>,
            ...group.items.map(([id, label]) => (
              <MenuItem key={id} value={id}>
                {t(label)}
              </MenuItem>
            )),
          ])}
        </Select>
      </FormControl>
      <Box sx={{ display: { xs: "none", md: "block" } }}>
        <Button
          fullWidth
          startIcon={<DashboardOutlined />}
          onClick={() => onSelect(home)}
          aria-current={section === home ? "page" : undefined}
          sx={{
            color: "#fff",
            justifyContent: "flex-start",
            bgcolor: section === home ? "#29465f" : "transparent",
          }}
        >
          {t(property.role === "gm" ? "overview" : "homeHub")}
        </Button>
        <Typography
          variant="overline"
          sx={{ px: 1, color: "#a8bdd1", fontSize: ".65rem" }}
        >
          {t("navMenu")}
        </Typography>
        {groups.map((group) => (
          <Box key={group.title} data-nav-group={group.title}>
            <Button
              fullWidth
              aria-expanded={expanded === group.title}
              aria-controls={`nav-${group.title}`}
              onClick={() =>
                setExpanded(expanded === group.title ? null : group.title)
              }
              endIcon={
                <ExpandMore
                  sx={{
                    transform:
                      expanded === group.title ? "rotate(180deg)" : "none",
                  }}
                />
              }
              sx={{
                color: "#e3edf6",
                textAlign: "left",
                justifyContent: "space-between",
                fontSize: ".8rem",
                px: 1,
                "&:hover": { bgcolor: "#203b54" },
                "& .MuiButton-endIcon": { ml: 0.25 },
              }}
            >
              {t(group.title)}
            </Button>
            <Box sx={{ display: expanded === group.title ? "block" : "none" }}>
              <Box
                id={`nav-${group.title}`}
                sx={{
                  borderLeft: "1px solid #40576b",
                  ml: 1,
                  pl: 0.5,
                  mb: 0.5,
                }}
              >
                {group.items.map(([id, label]) => (
                  <Button
                    key={id}
                    fullWidth
                    aria-current={section === id ? "page" : undefined}
                    onClick={() => onSelect(id)}
                    sx={{
                      justifyContent: "flex-start",
                      textAlign: "left",
                      px: 1,
                      py: 0.75,
                      fontSize: ".78rem",
                      lineHeight: 1.35,
                      minHeight: 36,
                      color: "#e3edf6",
                      bgcolor: section === id ? "#29465f" : "transparent",
                      "&:hover": { bgcolor: "#203b54" },
                    }}
                  >
                    {t(label)}
                  </Button>
                ))}
              </Box>
            </Box>
          </Box>
        ))}
      </Box>
    </Box>
  );
}
