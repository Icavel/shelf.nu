/**
 * Reports Registry
 *
 * Single source of truth for all available reports. Each report is defined
 * with its metadata, supported filters, and capabilities. The registry is
 * consumed by:
 * - Reports index page (to render the grid of available reports)
 * - Report runner (to validate reportId and load configuration)
 * - Export endpoint (to validate export requests)
 *
 * @see {@link file://./types.ts}
 * @see {@link file://../../routes/_layout+/reports._index.tsx}
 */

import type { ReportDefinition } from "./types";

/**
 * All available reports. Order determines display order in the reports index.
 *
 * Reports are grouped by category:
 * - overview: Cross-cutting reports (inventory snapshots, distributions)
 * - bookings: Booking lifecycle and compliance
 * - assets: Asset-specific activity and utilization
 * - custody: Custody tracking and history
 * - audits: Audit completion and compliance
 */
export const REPORTS: ReportDefinition[] = [
  // -------------------------------------------------------------------------
  // Booking Reports
  // -------------------------------------------------------------------------
  {
    id: "booking-compliance",
    title: "Conformidade de Reservas",
    description:
      "Acompanhe a conformidade do ciclo de vida das reservas: checkouts no prazo, devoluções atrasadas e itens em atraso.",
    category: "bookings",
    icon: "ClipboardCheck",
    enabled: true, // R2 — the first report we're building
    filters: [
      { type: "status", label: "Status", multi: true },
      { type: "team_member", label: "Responsável", multi: false },
      { type: "location", label: "Localização", multi: false },
    ],
    hasChart: true,
    exportable: true,
  },
  {
    id: "top-booked-assets",
    title: "Ativos Mais Reservados",
    description:
      "Identifique seus ativos mais frequentemente reservados e seus padrões de utilização.",
    category: "bookings",
    icon: "TrendingUp",
    enabled: true, // R3
    filters: [
      { type: "category", label: "Categoria", multi: true },
      { type: "location", label: "Localização", multi: false },
    ],
    hasChart: true,
    exportable: true,
  },
  {
    id: "monthly-booking-trends",
    title: "Tendências Mensais de Reservas",
    description:
      "Visualize as tendências de volume de reservas ao longo do tempo com comparações mês a mês.",
    category: "bookings",
    icon: "BarChart3",
    enabled: true, // R9
    filters: [
      { type: "category", label: "Categoria", multi: true },
      { type: "location", label: "Localização", multi: false },
    ],
    hasChart: true,
    exportable: true, // Monthly breakdown table can be exported
  },
  {
    id: "overdue-items",
    title: "Itens em Atraso",
    description:
      "Visualização em tempo real de todas as reservas atualmente em atraso que requerem atenção imediata.",
    category: "bookings",
    icon: "AlertTriangle",
    enabled: true, // R6
    filters: [
      { type: "team_member", label: "Responsável", multi: false },
      { type: "location", label: "Localização", multi: false },
    ],
    hasChart: false,
    exportable: true,
  },

  // -------------------------------------------------------------------------
  // Asset Reports
  // -------------------------------------------------------------------------
  {
    id: "asset-inventory",
    title: "Inventário de Ativos",
    description:
      "Instantâneo completo do inventário de ativos com recursos de filtragem e exportação.",
    category: "assets",
    icon: "Package",
    enabled: true, // R1
    filters: [
      { type: "category", label: "Categoria", multi: true },
      { type: "location", label: "Localização", multi: true },
      { type: "status", label: "Status", multi: true },
    ],
    hasChart: false,
    exportable: true,
  },
  {
    id: "asset-activity",
    title: "Resumo de Atividade de Ativos",
    description:
      "Histórico abrangente de atividades para todos os ativos, incluindo alterações, responsabilidade e reservas.",
    category: "assets",
    icon: "Activity",
    enabled: true, // R7
    filters: [
      { type: "asset", label: "Ativo", multi: false },
      { type: "category", label: "Categoria", multi: true },
    ],
    hasChart: true,
    exportable: true,
  },
  {
    id: "asset-utilization",
    title: "Utilização de Ativos",
    description:
      "Meça a eficácia do uso dos ativos com base no tempo de reserva e responsabilidade.",
    category: "assets",
    icon: "PieChart",
    enabled: true, // R8
    filters: [
      { type: "category", label: "Categoria", multi: true },
      { type: "location", label: "Localização", multi: false },
    ],
    hasChart: true,
    exportable: true,
  },
  {
    id: "idle-assets",
    title: "Ativos Ociosos",
    description:
      "Encontre ativos que não foram reservados ou retirados recentemente.",
    category: "assets",
    icon: "Clock",
    enabled: true, // R4
    filters: [
      { type: "category", label: "Categoria", multi: true },
      { type: "location", label: "Localização", multi: false },
    ],
    hasChart: false,
    exportable: true,
  },
  {
    id: "distribution",
    title: "Distribuição de Ativos",
    description:
      "Detalhamento dos ativos por categoria, localização e status para planejamento de inventário.",
    category: "assets",
    icon: "LayoutGrid",
    enabled: true, // R10
    filters: [],
    hasChart: true,
    exportable: true,
  },

  // -------------------------------------------------------------------------
  // Custody Reports
  // -------------------------------------------------------------------------
  {
    id: "custody-snapshot",
    title: "Instantâneo de Responsabilidade",
    description:
      "Visualização em tempo real de todos os ativos atualmente sob responsabilidade e seus membros da equipe atribuídos.",
    category: "custody",
    icon: "Users",
    enabled: true, // R5
    filters: [
      { type: "team_member", label: "Membro da Equipe", multi: false },
      { type: "location", label: "Localização", multi: false },
    ],
    hasChart: false,
    exportable: true,
  },
];

/**
 * Get a report definition by ID.
 *
 * @param reportId - The report's unique identifier
 * @returns The report definition, or undefined if not found
 */
export function getReportById(reportId: string): ReportDefinition | undefined {
  return REPORTS.find((r) => r.id === reportId);
}

/**
 * Get all enabled reports.
 *
 * @returns Array of reports that are currently enabled
 */
export function getEnabledReports(): ReportDefinition[] {
  return REPORTS.filter((r) => r.enabled);
}

/**
 * Get reports grouped by category.
 *
 * @returns Object with category keys and arrays of reports
 */
export function getReportsByCategory(): Record<string, ReportDefinition[]> {
  return REPORTS.reduce(
    (acc, report) => {
      const category = report.category;
      if (!acc[category]) {
        acc[category] = [];
      }
      acc[category].push(report);
      return acc;
    },
    {} as Record<string, ReportDefinition[]>
  );
}

/** Category metadata for display */
export const REPORT_CATEGORIES: Record<
  ReportDefinition["category"],
  { label: string; description: string }
> = {
  overview: {
    label: "Visão Geral",
    description: "Instantâneos de alto nível e distribuições",
  },
  bookings: {
    label: "Reservas",
    description: "Acompanhamento do ciclo de vida e conformidade de reservas",
  },
  assets: {
    label: "Ativos",
    description: "Atividade, utilização e inventário de ativos",
  },
  custody: {
    label: "Responsabilidade",
    description: "Atribuições e histórico de responsabilidade",
  },
  audits: {
    label: "Auditorias",
    description: "Conclusão e conformidade de auditorias",
  },
};
