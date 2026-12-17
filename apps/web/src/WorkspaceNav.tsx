import { Box, Button, Typography } from "@mui/material";
import DashboardOutlined from "@mui/icons-material/DashboardOutlined";
import ChecklistOutlined from "@mui/icons-material/ChecklistOutlined";
import MeetingRoomOutlined from "@mui/icons-material/MeetingRoomOutlined";
import InsightsOutlined from "@mui/icons-material/InsightsOutlined";
import SettingsOutlined from "@mui/icons-material/SettingsOutlined";
import { useTranslation } from "react-i18next";
import type { Property } from "./api";
import i18n from "./i18n";

i18n.addResourceBundle(
  "en",
  "translation",
  {
    navDaily: "Daily work",
    navProperty: "Property operations",
    navManagement: "Management",
    navAccount: "Account",
    navigation: "Workspace navigation",
  },
  true,
  true,
);
i18n.addResourceBundle(
  "es",
  "translation",
  {
    navDaily: "Trabajo diario",
    navProperty: "Operaciones",
    navManagement: "Administración",
    navAccount: "Cuenta",
    navigation: "Navegación",
  },
  true,
  true,
);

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
  const manager = property.permissions.includes("manage_team");
  const groups = [
    {
      title: "navDaily",
      icon: <ChecklistOutlined fontSize="small" />,
      items: [
        manager ? ["overview", "overview"] : ["home", "homeHub"],
        ["mywork", "opsMyWork"],
        ["calendar", "wsCalendar"],
        ["checklists", "checklists"],
        ["discussions", "opsDiscussions"],
        ["timeoff", "opsTimeOff"],
        ["handover", "handover"],
        ["notifications", "notifications"],
      ],
    },
    {
      title: "navProperty",
      icon: <MeetingRoomOutlined fontSize="small" />,
      items: [
        ["library", "wsLibrary"],
        ["quality", "qualityWalks"],
        ["housekeeping", "housekeeping"],
        ["work", "work"],
        (property.role === "gm" ||
          ["front_desk", "night_audit"].includes(property.department)) && [
          "inventory",
          "inventory",
        ],
        (property.role === "gm" ||
          ["housekeeping", "laundry"].includes(property.department)) && [
          "linen",
          "linen",
        ],
        ["events", "events"],
        ["policies", "propertyRules"],
      ],
    },
    {
      title: "navManagement",
      icon: <InsightsOutlined fontSize="small" />,
      items: [
        ["finance", "finance"],
        ["chargebacks", "chargebacks"],
        ...(manager
          ? [
              ["reports", "reports"],
              ["revenue", "revenue"],
              ["team", "team"],
              ["integrations", "integrations"],
              ["jobs", "jobs"],
              ["audit", "audit"],
            ]
          : []),
      ],
    },
    {
      title: "navAccount",
      icon: <SettingsOutlined fontSize="small" />,
      items: [["password", "changePassword"]],
    },
  ];
  return (
    <Box
      component="nav"
      aria-label={t("navigation")}
      sx={{
        bgcolor: "#102238",
        color: "#e3edf6",
        border: 1,
        borderColor: "divider",
        borderRadius: "16px",
        p: 1.5,
        display: "flex",
        flexDirection: { xs: "row", md: "column" },
        gap: { xs: 1, md: 2 },
        overflowX: "auto",
        position: { md: "sticky" },
        top: 16,
        maxHeight: { md: "calc(100vh - 32px)" },
        overflowY: { md: "auto" },
      }}
    >
      {groups.map((group) => (
        <Box
          key={group.title}
          sx={{
            display: "flex",
            flexDirection: { xs: "row", md: "column" },
            gap: 0.5,
            flexShrink: 0,
          }}
        >
          <Typography
            variant="overline"
            color="#a8bdd1"
            sx={{
              display: { xs: "none", md: "block" },
              px: 1.5,
              fontSize: ".66rem",
              fontWeight: 700,
              letterSpacing: 1,
            }}
          >
            {t(group.title)}
          </Typography>
          {group.items
            .filter((item): item is string[] => !!item)
            .map(([id, label]) => (
              <Button
                key={id}
                startIcon={
                  id === "overview" ? (
                    <DashboardOutlined fontSize="small" />
                  ) : (
                    group.icon
                  )
                }
                aria-current={section === id ? "page" : undefined}
                onClick={() => onSelect(id)}
                sx={{
                  justifyContent: "flex-start",
                  textAlign: "left",
                  px: 1.5,
                  py: 0.8,
                  fontSize: ".85rem",
                  whiteSpace: { xs: "nowrap", md: "normal" },
                  bgcolor: section === id ? "#29465f" : "transparent",
                  color: section === id ? "#ffffff" : "#d7e5f2",
                  "&:hover": {
                    bgcolor: section === id ? "#355b76" : "#203b54",
                  },
                }}
              >
                {t(label)}
              </Button>
            ))}
        </Box>
      ))}
    </Box>
  );
}
