/* eslint-disable react/prop-types */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  ButtonGroup,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControl,
  IconButton,
  InputLabel,
  ListSubheader,
  MenuItem,
  Paper,
  Select,
  Snackbar,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography
} from '@mui/material';
import {
  Add as AddIcon,
  AttachMoney as AttachMoneyIcon,
  BarChart as BarChartIcon,
  Campaign as CampaignIcon,
  ChevronLeft as ChevronLeftIcon,
  ChevronRight as ChevronRightIcon,
  Clear as ClearIcon,
  Close as CloseIcon,
  ContentCopy as ContentCopyIcon,
  DashboardCustomize as DashboardCustomizeIcon,
  Delete as DeleteIcon,
  Download as DownloadIcon,
  DragIndicator as DragIndicatorIcon,
  Edit as EditIcon,
  FilterAlt as FilterAltIcon,
  Groups as GroupsIcon,
  Insights as InsightsIcon,
  Inventory2 as InventoryIcon,
  PieChart as PieChartIcon,
  ReceiptLong as ReceiptLongIcon,
  Refresh as RefreshIcon,
  Speed as SpeedIcon,
  Storefront as StorefrontIcon,
  TableChart as TableChartIcon,
  Tune as TuneIcon
} from '@mui/icons-material';
import {
  ArcElement,
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Legend,
  LinearScale,
  Tooltip as ChartTooltip
} from 'chart.js';
import { Bar, Doughnut } from 'react-chartjs-2';
import Swal from 'sweetalert2';
import * as XLSX from 'xlsx';
import { supabase } from '../../config/supabase';
import './ReportePersonalizado.css';

ChartJS.register(ArcElement, BarElement, CategoryScale, LinearScale, ChartTooltip, Legend);

const STORAGE_PREFIX = 'padd:reporte-personalizado:v1:';
const PAGE_SIZE = 1000;
const MAX_ROWS = 60000;
const PALETTE = [
  '#4F46E5', '#EF4D36', '#FDB022', '#34D399', '#10B981',
  '#0EA5E9', '#8B5CF6', '#EC4899', '#F97316', '#14B8A6',
  '#6366F1', '#84CC16', '#E11D48', '#0891B2', '#A855F7'
];

const currencyFormatter = new Intl.NumberFormat('es-CL', {
  style: 'currency',
  currency: 'CLP',
  maximumFractionDigits: 0
});
const numberFormatter = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 0 });
const compactFormatter = new Intl.NumberFormat('es-CL', {
  notation: 'compact',
  maximumFractionDigits: 1
});

const fmtCurrency = (value) => currencyFormatter.format(Number(value) || 0);
const fmtNumber = (value) => numberFormatter.format(Number(value) || 0);
const fmtCompact = (value) => {
  const num = Number(value) || 0;
  return Math.abs(num) >= 10000 ? `$${compactFormatter.format(num)}` : fmtCurrency(num);
};
const fmtByUnit = (value, unit) => (unit === 'currency' ? fmtCurrency(value) : fmtNumber(value));
const fmtByUnitShort = (value, unit) => (unit === 'currency' ? fmtCompact(value) : fmtNumber(value));

const pluralize = (count, singular, plural) => {
  const numeric = Number(count) || 0;
  return `${fmtNumber(numeric)} ${numeric === 1 ? singular : plural}`;
};

const truncate = (text, max = 26) => {
  const value = String(text ?? '');
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
};

const summarizeNames = (labels, max = 2) => {
  if (!labels.length) return '';
  if (labels.length <= max) return labels.join(', ');
  return `${labels.slice(0, max).join(', ')} y ${labels.length - max} más`;
};

const makeId = () => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `rp_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
};

const nowIso = () => new Date().toISOString();

const formatDateTime = (value) => {
  if (!value) return '';
  try {
    return new Date(value).toLocaleString('es-CL', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return '';
  }
};

const extractAlternativeIds = (value) => {
  if (!value) return [];
  const clean = (list) => list
    .map((item) => (typeof item === 'number' ? item : Number(item)))
    .filter((item) => Number.isFinite(item));

  try {
    if (Array.isArray(value)) return clean(value);

    if (typeof value === 'string') {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) return clean(parsed);
      if (parsed && typeof parsed === 'object') return clean(Object.values(parsed));
      return [];
    }

    if (typeof value === 'object') return clean(Object.values(value));
  } catch {
    return [];
  }

  return [];
};

const isOrderActive = (order) => {
  const estado = String(order?.estado ?? '').trim().toLowerCase();
  if (!estado) return true;
  if (estado.includes('anulad')) return false;
  return true;
};

const firstNumber = (...values) => {
  for (const value of values) {
    const num = Number(value);
    if (Number.isFinite(num) && num !== 0) return num;
  }
  return 0;
};

const ICON_MAP = {
  money: AttachMoneyIcon,
  orders: ReceiptLongIcon,
  campaign: CampaignIcon,
  clients: GroupsIcon,
  catalog: StorefrontIcon,
  chart: BarChartIcon,
  pie: PieChartIcon,
  table: TableChartIcon,
  speed: SpeedIcon,
  inventory: InventoryIcon
};

const SourceIcon = ({ name, ...props }) => {
  const Component = ICON_MAP[name] || InsightsIcon;
  return <Component {...props} />;
};

const SOURCE_CATEGORIES = ['Indicadores', 'Inversión', 'Campañas', 'Órdenes', 'Catálogo'];

const CAMPANA_ESTADO_OPTIONS = [
  { id: 'activa', label: 'Activas' },
  { id: 'inactiva', label: 'Inactivas' }
];

const ALL_FILTER_VALUE = 'all';

const makeAllOption = (label = 'Todos') => ({
  id: ALL_FILTER_VALUE,
  label,
  isAll: true
});

const withAllOption = (items, label = 'Todos') => [
  makeAllOption(label),
  ...(items || [])
];

const isAllSelection = (selection) => (
  Array.isArray(selection) && selection.includes(ALL_FILTER_VALUE)
);

const specificIds = (selection) => (isAllSelection(selection) ? [] : (selection || []));

const buildSelectedOptions = (optionsList, selection, allLabel = 'Todos') => {
  if (isAllSelection(selection)) return [makeAllOption(allLabel)];
  return (optionsList || []).filter((option) => (selection || []).includes(option.id));
};

const resolveFilterSelection = (selected, currentSelection) => {
  const currentHasAll = isAllSelection(currentSelection);
  const selectedHasAll = (selected || []).some((option) => option.id === ALL_FILTER_VALUE);
  const specificValues = (selected || [])
    .filter((option) => option.id !== ALL_FILTER_VALUE)
    .map((option) => option.id);

  if (selectedHasAll) {
    // Si ya estaba "Todos", el usuario agregó una opción específica:
    // se conserva esa opción y se quita "Todos".
    if (currentHasAll) return specificValues;
    // Si "Todos" se acaba de elegir, se descartan las opciones específicas.
    return [ALL_FILTER_VALUE];
  }

  return specificValues;
};

const SOURCES = [
  {
    key: 'kpi_inversion_total',
    label: 'Inversión total',
    description: 'Monto acumulado de las alternativas asociadas a órdenes vigentes.',
    category: 'Indicadores',
    kind: 'kpi',
    unit: 'currency',
    icon: 'money'
  },
  {
    key: 'kpi_ordenes_vigentes',
    label: 'Órdenes vigentes',
    description: 'Cantidad de órdenes de publicidad activas (excluye anuladas y reemplazadas).',
    category: 'Indicadores',
    kind: 'kpi',
    unit: 'number',
    icon: 'orders'
  },
  {
    key: 'kpi_ordenes_totales',
    label: 'Órdenes totales',
    description: 'Todas las órdenes registradas, incluyendo anuladas y reemplazadas.',
    category: 'Indicadores',
    kind: 'kpi',
    unit: 'number',
    icon: 'orders'
  },
  {
    key: 'kpi_ticket_promedio',
    label: 'Ticket promedio por orden',
    description: 'Inversión total dividida por la cantidad de órdenes vigentes.',
    category: 'Indicadores',
    kind: 'kpi',
    unit: 'currency',
    icon: 'speed'
  },
  {
    key: 'kpi_campanas_activas',
    label: 'Campañas activas',
    description: 'Campañas con estado activo en el maestro de campañas.',
    category: 'Indicadores',
    kind: 'kpi',
    unit: 'number',
    icon: 'campaign'
  },
  {
    key: 'kpi_clientes_con_campanas',
    label: 'Clientes con campañas',
    description: 'Clientes distintos que tienen al menos una campaña registrada.',
    category: 'Indicadores',
    kind: 'kpi',
    unit: 'number',
    icon: 'clients'
  },
  {
    key: 'kpi_proveedores_total',
    label: 'Proveedores registrados',
    description: 'Total de proveedores en el maestro comercial.',
    category: 'Indicadores',
    kind: 'kpi',
    unit: 'number',
    icon: 'catalog'
  },
  {
    key: 'top_clientes_inversion',
    label: 'Clientes con mayor inversión',
    description: 'Ranking de clientes según el monto invertido en órdenes vigentes.',
    category: 'Inversión',
    kind: 'series',
    unit: 'currency',
    icon: 'clients',
    defaultViz: 'bar',
    defaultSize: 'md',
    defaultLimit: 10
  },
  {
    key: 'top_agencias_inversion',
    label: 'Agencias con mayor inversión',
    description: 'Ranking de agencias según el monto invertido por sus campañas.',
    category: 'Inversión',
    kind: 'series',
    unit: 'currency',
    icon: 'catalog',
    defaultViz: 'bar',
    defaultSize: 'md',
    defaultLimit: 10
  },
  {
    key: 'top_campanas_inversion',
    label: 'Campañas con mayor inversión',
    description: 'Ranking de campañas según el monto invertido en órdenes vigentes.',
    category: 'Inversión',
    kind: 'series',
    unit: 'currency',
    icon: 'campaign',
    defaultViz: 'bar',
    defaultSize: 'md',
    defaultLimit: 10
  },
  {
    key: 'top_proveedores_inversion',
    label: 'Proveedores con mayor inversión',
    description: 'Ranking de proveedores según el monto de los contratos utilizados.',
    category: 'Inversión',
    kind: 'series',
    unit: 'currency',
    icon: 'catalog',
    defaultViz: 'table',
    defaultSize: 'md',
    defaultLimit: 10
  },
  {
    key: 'top_soportes_inversion',
    label: 'Soportes con mayor inversión',
    description: 'Ranking de soportes publicitarios según el monto invertido.',
    category: 'Inversión',
    kind: 'series',
    unit: 'currency',
    icon: 'catalog',
    defaultViz: 'table',
    defaultSize: 'md',
    defaultLimit: 10
  },
  {
    key: 'top_contratos_inversion',
    label: 'Contratos con mayor inversión',
    description: 'Ranking de contratos según el monto invertido en sus alternativas.',
    category: 'Inversión',
    kind: 'series',
    unit: 'currency',
    icon: 'orders',
    defaultViz: 'table',
    defaultSize: 'md',
    defaultLimit: 10
  },
  {
    key: 'contratos_por_forma_pago',
    label: 'Contratos por forma de pago',
    description: 'Distribución de la inversión según la forma de pago de cada contrato.',
    category: 'Inversión',
    kind: 'series',
    unit: 'currency',
    icon: 'orders',
    defaultViz: 'pie',
    defaultSize: 'md',
    defaultLimit: 10
  },
  {
    key: 'top_medios_inversion',
    label: 'Medios con mayor inversión',
    description: 'Ranking de medios según el monto invertido en sus soportes.',
    category: 'Inversión',
    kind: 'series',
    unit: 'currency',
    icon: 'catalog',
    defaultViz: 'bar',
    defaultSize: 'md',
    defaultLimit: 10
  },
  {
    key: 'inversion_por_mes',
    label: 'Inversión por mes',
    description: 'Evolución mensual de la inversión según el período de cada alternativa.',
    category: 'Inversión',
    kind: 'series',
    unit: 'currency',
    icon: 'chart',
    defaultViz: 'bar',
    defaultSize: 'lg',
    defaultLimit: 12
  },
  {
    key: 'clientes_mas_campanas',
    label: 'Clientes con más campañas',
    description: 'Clientes ordenados por cantidad total de campañas registradas.',
    category: 'Campañas',
    kind: 'series',
    unit: 'number',
    icon: 'clients',
    defaultViz: 'bar',
    defaultSize: 'md',
    defaultLimit: 10
  },
  {
    key: 'clientes_mas_campanas_activas',
    label: 'Clientes con más campañas activas',
    description: 'Clientes ordenados por cantidad de campañas actualmente activas.',
    category: 'Campañas',
    kind: 'series',
    unit: 'number',
    icon: 'clients',
    defaultViz: 'bar',
    defaultSize: 'md',
    defaultLimit: 10
  },
  {
    key: 'campanas_mayor_presupuesto',
    label: 'Campañas con mayor presupuesto',
    description: 'Campañas ordenadas por presupuesto declarado.',
    category: 'Campañas',
    kind: 'series',
    unit: 'currency',
    icon: 'campaign',
    defaultViz: 'table',
    defaultSize: 'md',
    defaultLimit: 10
  },
  {
    key: 'campanas_por_estado',
    label: 'Campañas por estado',
    description: 'Distribución de campañas activas e inactivas.',
    category: 'Campañas',
    kind: 'series',
    unit: 'number',
    icon: 'pie',
    defaultViz: 'pie',
    defaultSize: 'sm',
    defaultLimit: 10
  },
  {
    key: 'productos_mayor_presupuesto',
    label: 'Productos con mayor presupuesto',
    description: 'Productos agrupados por el presupuesto de sus campañas.',
    category: 'Catálogo',
    kind: 'series',
    unit: 'currency',
    icon: 'inventory',
    defaultViz: 'table',
    defaultSize: 'md',
    defaultLimit: 10
  },
  {
    key: 'ordenes_por_estado',
    label: 'Órdenes por estado',
    description: 'Distribución de todas las órdenes según su estado actual.',
    category: 'Órdenes',
    kind: 'series',
    unit: 'number',
    icon: 'pie',
    defaultViz: 'pie',
    defaultSize: 'md',
    defaultLimit: 10
  },
  {
    key: 'ordenes_por_mes',
    label: 'Órdenes emitidas por mes',
    description: 'Cantidad de órdenes vigentes agrupadas por mes de creación.',
    category: 'Órdenes',
    kind: 'series',
    unit: 'number',
    icon: 'chart',
    defaultViz: 'bar',
    defaultSize: 'md',
    defaultLimit: 12
  },
  {
    key: 'ordenes_por_cliente',
    label: 'Clientes con más órdenes',
    description: 'Clientes ordenados por cantidad de órdenes vigentes emitidas.',
    category: 'Órdenes',
    kind: 'series',
    unit: 'number',
    icon: 'orders',
    defaultViz: 'table',
    defaultSize: 'md',
    defaultLimit: 10
  }
];


const SOURCE_MAP = SOURCES.reduce((acc, source) => {
  acc[source.key] = source;
  return acc;
}, {});

const vizLabel = {
  kpi: 'Indicador',
  bar: 'Barras',
  pie: 'Torta',
  table: 'Tabla'
};

const sizeLabel = {
  sm: 'Pequeño',
  md: 'Mediano',
  lg: 'Grande'
};

const sizeCycle = { sm: 'md', md: 'lg', lg: 'sm' };

const allowedViz = (source) => (source?.kind === 'kpi' ? ['kpi'] : ['bar', 'pie', 'table']);

const makeWidget = (sourceKey, overrides = {}) => {
  const source = SOURCE_MAP[sourceKey] || SOURCES[0];
  return {
    id: makeId(),
    sourceKey: source.key,
    title: source.label,
    viz: source.kind === 'kpi' ? 'kpi' : source.defaultViz,
    size: source.defaultSize || (source.kind === 'kpi' ? 'sm' : 'md'),
    limit: source.defaultLimit || 10,
    ...overrides
  };
};

const DEFAULT_WIDGETS = () => [
  makeWidget('kpi_inversion_total'),
  makeWidget('kpi_ordenes_vigentes'),
  makeWidget('kpi_campanas_activas'),
  makeWidget('kpi_clientes_con_campanas'),
  makeWidget('top_clientes_inversion'),
  makeWidget('clientes_mas_campanas', { viz: 'table' }),
  makeWidget('inversion_por_mes'),
  makeWidget('ordenes_por_estado', { viz: 'pie' }),
  makeWidget('top_proveedores_inversion', { viz: 'table' }),
  makeWidget('top_contratos_inversion', { viz: 'table' }),
  makeWidget('contratos_por_forma_pago', { viz: 'pie' })
];

const createDashboard = (nombre, withDefaults = true) => ({
  id: makeId(),
  nombre: nombre || 'Mi reporte',
  widgets: withDefaults ? DEFAULT_WIDGETS() : [],
  filters: emptyFilters(),
  createdAt: nowIso(),
  updatedAt: nowIso()
});

const emptyFilters = () => ({
  anio: [],
  meses: [],
  clientes: [],
  agencias: [],
  campanas: [],
  productos: [],
  proveedores: [],
  medios: [],
  soportes: [],
  contratos: [],
  estadosCampana: []
});

const normalizeFilters = (filters) => {
  if (!filters || typeof filters !== 'object') return emptyFilters();

  const toSelectionArray = (value) => {
    if (!Array.isArray(value)) return [];
    if (value.includes(ALL_FILTER_VALUE)) return [ALL_FILTER_VALUE];
    return [...new Set(value.map(Number).filter((item) => Number.isFinite(item)))];
  };

  const toStateArray = (value) => {
    if (!Array.isArray(value)) return [];
    if (value.includes(ALL_FILTER_VALUE)) return [ALL_FILTER_VALUE];
    return [...new Set(value.filter((item) => item === 'activa' || item === 'inactiva'))];
  };

  return {
    anio: toSelectionArray(filters.anio),
    meses: toSelectionArray(filters.meses),
    clientes: toSelectionArray(filters.clientes),
    agencias: toSelectionArray(filters.agencias),
    campanas: toSelectionArray(filters.campanas),
    productos: toSelectionArray(filters.productos),
    proveedores: toSelectionArray(filters.proveedores),
    medios: toSelectionArray(filters.medios),
    soportes: toSelectionArray(filters.soportes),
    contratos: toSelectionArray(filters.contratos),
    estadosCampana: toStateArray(filters.estadosCampana)
  };
};

const getCurrentUser = () => {
  try {
    const raw = localStorage.getItem('user');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

const getStorageKey = () => {
  const user = getCurrentUser();
  return `${STORAGE_PREFIX}${user?.id_usuario ?? 'anonimo'}`;
};

const normalizeDashboard = (dashboard) => {
  if (!dashboard || typeof dashboard !== 'object') return null;
  const widgets = Array.isArray(dashboard.widgets)
    ? dashboard.widgets
        .filter((widget) => widget && SOURCE_MAP[widget.sourceKey])
        .map((widget) => {
          const source = SOURCE_MAP[widget.sourceKey];
          const vizOptions = allowedViz(source);
          return {
            id: widget.id || makeId(),
            sourceKey: source.key,
            title: widget.title || source.label,
            viz: vizOptions.includes(widget.viz) ? widget.viz : vizOptions[0],
            size: ['sm', 'md', 'lg'].includes(widget.size) ? widget.size : 'md',
            limit: Number(widget.limit) > 0 ? Math.min(25, Math.max(10, Number(widget.limit))) : 10
          };
        })
    : [];

  return {
    id: dashboard.id || makeId(),
    nombre: String(dashboard.nombre || 'Reporte importado').slice(0, 80),
    widgets,
    filters: normalizeFilters(dashboard.filters),
    createdAt: dashboard.createdAt || nowIso(),
    updatedAt: dashboard.updatedAt || nowIso()
  };
};

// Widgets incorporados después del lanzamiento inicial: se agregan a los
// dashboards ya guardados, sin tocar los que el usuario armó ni duplicar.
const LATE_DEFAULT_WIDGETS = ['top_contratos_inversion', 'contratos_por_forma_pago'];

const withNewDefaultWidgets = (dashboard) => {
  const existing = new Set((dashboard.widgets || []).map((widget) => widget.sourceKey));
  const missing = LATE_DEFAULT_WIDGETS.filter((key) => !existing.has(key) && SOURCE_MAP[key]);
  if (!missing.length) return dashboard;

  return {
    ...dashboard,
    widgets: [...(dashboard.widgets || []), ...missing.map((key) => makeWidget(key))]
  };
};

const rowToDashboard = (row) => ({
  id: row.id,
  nombre: row.nombre || 'Mi reporte',
  widgets: Array.isArray(row.widgets) ? row.widgets : [],
  filters: normalizeFilters(row.filtros),
  createdAt: row.created_at || nowIso(),
  updatedAt: row.updated_at || nowIso()
});

const dashboardToRow = (dashboard, idUsuario, orden = 0) => ({
  id: dashboard.id || makeId(),
  id_usuario: idUsuario,
  nombre: String(dashboard.nombre || 'Mi reporte').slice(0, 80),
  widgets: Array.isArray(dashboard.widgets) ? dashboard.widgets : [],
  filtros: normalizeFilters(dashboard.filters),
  orden,
  created_at: dashboard.createdAt || nowIso(),
  updated_at: dashboard.updatedAt || nowIso()
});

const readLocalState = () => {
  try {
    const raw = localStorage.getItem(getStorageKey());
    if (!raw) return { legacy: null, activeId: '' };
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed?.dashboards)) {
      return { legacy: parsed, activeId: parsed.activeId || '' };
    }
    return { legacy: null, activeId: parsed?.activeId || '' };
  } catch (error) {
    console.warn('No se pudo leer el estado local del reporte personalizado:', error);
    return { legacy: null, activeId: '' };
  }
};

const groupSum = (items, labelGetter, valueGetter) => {
  const map = new Map();
  items.forEach((item) => {
    const label = String(labelGetter(item) || 'Sin dato').trim() || 'Sin dato';
    const value = Number(valueGetter(item)) || 0;
    map.set(label, (map.get(label) || 0) + value);
  });
  return [...map.entries()]
    .map(([label, value]) => ({ label, value }))
    .sort((a, b) => b.value - a.value);
};

const groupCount = (items, labelGetter) => groupSum(items, labelGetter, () => 1);

const groupPeriod = (items, labelGetter, sortGetter) => {
  const map = new Map();
  items.forEach((item) => {
    const label = labelGetter(item);
    if (!label) return;
    const sortKey = Number(sortGetter(item)) || 0;
    const current = map.get(label) || { label, value: 0, sortKey };
    current.value += Number(item.monto) || 0;
    map.set(label, current);
  });
  return [...map.values()]
    .sort((a, b) => a.sortKey - b.sortKey)
    .map(({ label, value }) => ({ label, value }));
};

const monthNameFromDate = (value) => {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString('es-CL', { month: 'short', year: 'numeric' });
};

const monthSortFromDate = (value) => {
  if (!value) return 0;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 0;
  return date.getFullYear() * 100 + (date.getMonth() + 1);
};

const fetchPagedQuery = async (buildQuery) => {
  const rows = [];
  let from = 0;

  while (from < MAX_ROWS) {
    const { data, error } = await buildQuery().range(from, from + PAGE_SIZE - 1);
    if (error) throw error;

    const batch = data || [];
    rows.push(...batch);

    if (batch.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }

  return rows;
};

const fetchInChunks = async (table, columns, column, values, orderColumn = null) => {
  const unique = [...new Set((values || []).map(Number).filter((value) => Number.isFinite(value)))];
  if (!unique.length) return [];

  const rows = [];
  const chunkSize = 300;

  for (let index = 0; index < unique.length; index += chunkSize) {
    let query = supabase
      .from(table)
      .select(columns)
      .in(column, unique.slice(index, index + chunkSize));

    if (orderColumn) query = query.order(orderColumn, { ascending: true });

    const { data, error } = await query;
    if (error) throw error;
    rows.push(...(data || []));
  }

  return rows;
};

const emptyRawData = () => ({
  ordenes: [],
  campanas: [],
  clientes: [],
  agencias: [],
  contratos: [],
  proveedores: [],
  formasDePago: [],
  soportes: [],
  medios: [],
  productos: [],
  anios: [],
  meses: [],
  alternativas: []
});

const hasActiveFilters = (filters) => {
  const normalized = normalizeFilters(filters);
  return normalized.anio.length > 0
    || normalized.meses.length > 0
    || normalized.clientes.length > 0
    || normalized.agencias.length > 0
    || normalized.campanas.length > 0
    || normalized.productos.length > 0
    || normalized.proveedores.length > 0
    || normalized.medios.length > 0
    || normalized.soportes.length > 0
    || normalized.contratos.length > 0
    || normalized.estadosCampana.length > 0;
};

const fetchFilteredRaw = async (filters) => {
  const f = normalizeFilters(filters);
  if (!hasActiveFilters(f)) return null;

  const filterClientes = specificIds(f.clientes);
  const filterAgencias = specificIds(f.agencias);
  const filterProductos = specificIds(f.productos);
  const filterCampanas = specificIds(f.campanas);
  const filterMeses = specificIds(f.meses);
  const filterMedios = specificIds(f.medios);
  const filterSoportes = specificIds(f.soportes);
  const filterAnios = specificIds(f.anio);
  const filterContratos = specificIds(f.contratos);
  const filterProveedores = specificIds(f.proveedores);
  const filterEstados = specificIds(f.estadosCampana);

  const buildCampaigns = () => {
    let query = supabase
      .from('Campania')
      .select('id_campania, NombreCampania, Presupuesto, estado, fechaCreacion, Anio, id_Cliente, Id_Agencia, id_Producto')
      .order('id_campania', { ascending: true });

    if (filterClientes.length) query = query.in('id_Cliente', filterClientes);
    if (filterAgencias.length) query = query.in('Id_Agencia', filterAgencias);
    if (filterProductos.length) query = query.in('id_Producto', filterProductos);
    if (filterCampanas.length) query = query.in('id_campania', filterCampanas);
    if (filterAnios.length) query = query.in('Anio', filterAnios);
    if (filterEstados.length === 1) query = query.eq('estado', filterEstados[0] === 'activa');

    return query;
  };

  const campanasBase = await fetchPagedQuery(buildCampaigns);
  if (!campanasBase.length) return emptyRawData();

  const baseCampaignIds = [...new Set(
    campanasBase.map((campaign) => Number(campaign.id_campania)).filter(Boolean)
  )];
  if (!baseCampaignIds.length) return emptyRawData();

  let providerContractIds = null;
  if (filterProveedores.length) {
    const contracts = await fetchInChunks('Contratos', 'id', 'IdProveedor', filterProveedores, 'id');
    providerContractIds = contracts.map((contract) => Number(contract.id)).filter(Boolean);
    if (!providerContractIds.length) return emptyRawData();
  }

  const buildAlternatives = () => {
    let query = supabase
      .from('alternativa')
      .select('id, numerorden, anio, mes, id_campania, num_contrato, id_soporte, medio, total_general, total_bruto, total_neto, anulada')
      .order('id', { ascending: true })
      .or(`id_campania.in.(${baseCampaignIds.join(',')}),id_campania.is.null`);

    if (filterAnios.length) query = query.in('anio', filterAnios);
    if (filterMeses.length) query = query.in('mes', filterMeses);
    if (filterMedios.length) query = query.in('medio', filterMedios);
    if (filterSoportes.length) query = query.in('id_soporte', filterSoportes);
    if (filterContratos.length) query = query.in('num_contrato', filterContratos);
    if (providerContractIds) query = query.in('num_contrato', providerContractIds);

    return query;
  };

  const alternativesRaw = await fetchPagedQuery(buildAlternatives);
  const alternativas = alternativesRaw.filter((alt) => alt.anulada !== true);

  const needsAlternativeMatch = filterMeses.length > 0
    || filterProveedores.length > 0
    || filterMedios.length > 0
    || filterSoportes.length > 0;

  const altCampaignIds = new Set(
    alternativas.map((alt) => Number(alt.id_campania)).filter(Boolean)
  );
  const campanasFiltradas = needsAlternativeMatch
    ? campanasBase.filter((campaign) => altCampaignIds.has(Number(campaign.id_campania)))
    : campanasBase;

  const campaignIds = [...new Set(
    campanasFiltradas.map((campaign) => Number(campaign.id_campania)).filter(Boolean)
  )];
  if (!campaignIds.length) return emptyRawData();

  const orderNumbers = new Set(
    alternativas.map((alt) => Number(alt.numerorden)).filter((number) => Number.isFinite(number) && number > 0)
  );

  let ordenes = [];
  const buildOrders = () => supabase
    .from('OrdenesDePublicidad')
    .select('id_ordenes_de_comprar, numero_correlativo, fechaCreacion, created_at, estado, copia, alternativas_plan_orden, id_campania, id_contrato, id_soporte, orden_remplaza')
    .order('id_ordenes_de_comprar', { ascending: true })
    .in('id_campania', campaignIds);

  const ordersRaw = await fetchPagedQuery(buildOrders);
  ordenes = needsAlternativeMatch
    ? ordersRaw.filter((order) => orderNumbers.has(Number(order.numero_correlativo)))
    : ordersRaw;

  const clientIds = campanasFiltradas.map((campaign) => Number(campaign.id_Cliente)).filter(Boolean);
  const agencyIds = campanasFiltradas.map((campaign) => Number(campaign.Id_Agencia)).filter(Boolean);
  const productIds = campanasFiltradas.map((campaign) => Number(campaign.id_Producto)).filter(Boolean);
  const yearIds = [
    ...campanasFiltradas.map((campaign) => Number(campaign.Anio)),
    ...alternativas.map((alt) => Number(alt.anio))
  ].filter(Boolean);
  const supportIds = [
    ...alternativas.map((alt) => Number(alt.id_soporte)),
    ...ordenes.map((order) => Number(order.id_soporte))
  ].filter(Boolean);
  const contractIds = [
    ...alternativas.map((alt) => Number(alt.num_contrato)),
    ...ordenes.map((order) => Number(order.id_contrato))
  ].filter(Boolean);
  const altMediaIds = alternativas.map((alt) => Number(alt.medio)).filter(Boolean);
  const monthIds = [
    ...alternativas.map((alt) => Number(alt.mes)),
    ...filterMeses
  ].filter(Boolean);

  const [clientes, agencias, productos, anios, meses, contratos, soportes] = await Promise.all([
    fetchInChunks('Clientes', 'id_cliente, nombreCliente, razonSocial', 'id_cliente', clientIds, 'id_cliente'),
    fetchInChunks('Agencias', 'id, NombreIdentificador, NombreDeFantasia, RazonSocial', 'id', agencyIds, 'id'),
    fetchInChunks('Productos', 'id, NombreDelProducto, Id_Cliente', 'id', productIds, 'id'),
    fetchInChunks('Anios', 'id, years', 'id', yearIds, 'id'),
    fetchInChunks('Meses', 'Id, Nombre', 'Id', monthIds, 'Id'),
    fetchInChunks('Contratos', 'id, NombreContrato, IdProveedor, id_FormadePago', 'id', contractIds, 'id'),
    fetchInChunks('Soportes', 'id_soporte, nombreIdentficiador, id_medios', 'id_soporte', supportIds, 'id_soporte')
  ]);

  const providerIds = contratos.map((contract) => Number(contract.IdProveedor)).filter(Boolean);
  const paymentMethodIds = contratos.map((contract) => Number(contract.id_FormadePago)).filter(Boolean);
  const mediaIds = [
    ...altMediaIds,
    ...soportes.map((support) => Number(support.id_medios)).filter(Boolean)
  ];
  const [proveedores, medios, formasDePago] = await Promise.all([
    fetchInChunks('Proveedores', 'id_proveedor, nombreProveedor', 'id_proveedor', providerIds, 'id_proveedor'),
    fetchInChunks('Medios', 'id, NombredelMedio', 'id', mediaIds, 'id'),
    fetchInChunks('FormaDePago', 'id, NombreFormadePago', 'id', paymentMethodIds, 'id')
  ]);

  return {
    ordenes,
    campanas: campanasFiltradas,
    clientes,
    agencias,
    contratos,
    proveedores,
    formasDePago,
    soportes,
    medios,
    productos,
    anios,
    meses,
    alternativas
  };
};

const loadClientesOptions = async () => {
  const rows = await fetchPagedQuery(() => supabase
    .from('Clientes')
    .select('id_cliente, nombreCliente, razonSocial')
    .order('nombreCliente', { ascending: true }));

  return rows.map((client) => ({
    id: Number(client.id_cliente),
    label: client.nombreCliente || client.razonSocial || `Cliente ${client.id_cliente}`
  }));
};

const loadAniosOptions = async () => {
  const rows = await fetchPagedQuery(() => supabase
    .from('Anios')
    .select('id, years')
    .order('years', { ascending: false }));

  return rows.map((year) => ({ id: Number(year.id), label: String(year.years) }));
};

const loadMesesOptions = async () => {
  const rows = await fetchPagedQuery(() => supabase
    .from('Meses')
    .select('Id, Nombre')
    .order('Id', { ascending: true }));

  return rows.map((month) => ({ id: Number(month.Id), label: month.Nombre }));
};

const loadAgenciasOptions = async (filters) => {
  const clientes = specificIds(filters.clientes);
  const productos = specificIds(filters.productos);
  const campanas = specificIds(filters.campanas);
  const estados = specificIds(filters.estadosCampana);

  const hasParentFilter = clientes.length > 0
    || productos.length > 0
    || campanas.length > 0
    || filters.anio.length > 0
    || estados.length > 0;

  if (!hasParentFilter) {
    const rows = await fetchPagedQuery(() => supabase
      .from('Agencias')
      .select('id, NombreIdentificador, NombreDeFantasia, RazonSocial')
      .order('NombreIdentificador', { ascending: true }));

    return rows.map((agency) => ({
      id: Number(agency.id),
      label: agency.NombreIdentificador || agency.NombreDeFantasia || agency.RazonSocial || `Agencia ${agency.id}`
    }));
  }

  const campaignRows = await fetchPagedQuery(() => {
    let query = supabase
      .from('Campania')
      .select('Id_Agencia')
      .order('id_campania', { ascending: true });

    if (clientes.length) query = query.in('id_Cliente', clientes);
    if (productos.length) query = query.in('id_Producto', productos);
    if (campanas.length) query = query.in('id_campania', campanas);
    if (filters.anio.length) query = query.in('Anio', filters.anio);
    if (estados.length === 1) {
      query = query.eq('estado', estados[0] === 'activa');
    }

    return query;
  });

  const agencyIds = [...new Set(campaignRows.map((row) => Number(row.Id_Agencia)).filter(Boolean))];
  if (!agencyIds.length) return [];

  const rows = await fetchInChunks(
    'Agencias',
    'id, NombreIdentificador, NombreDeFantasia, RazonSocial',
    'id',
    agencyIds,
    'id'
  );

  return rows.map((agency) => ({
    id: Number(agency.id),
    label: agency.NombreIdentificador || agency.NombreDeFantasia || agency.RazonSocial || `Agencia ${agency.id}`
  }));
};

const loadProductosOptions = async (filters) => {
  const clientes = specificIds(filters.clientes);
  const agencias = specificIds(filters.agencias);
  const campanas = specificIds(filters.campanas);
  const estados = specificIds(filters.estadosCampana);

  const hasParentFilter = clientes.length > 0
    || agencias.length > 0
    || campanas.length > 0
    || filters.anio.length > 0
    || estados.length > 0;

  if (!hasParentFilter) {
    const rows = await fetchPagedQuery(() => supabase
      .from('Productos')
      .select('id, NombreDelProducto, Id_Cliente')
      .order('NombreDelProducto', { ascending: true }));

    return rows.map((product) => ({
      id: Number(product.id),
      label: product.NombreDelProducto || `Producto ${product.id}`
    }));
  }

  const campaignRows = await fetchPagedQuery(() => {
    let query = supabase
      .from('Campania')
      .select('id_Producto')
      .order('id_campania', { ascending: true });

    if (clientes.length) query = query.in('id_Cliente', clientes);
    if (agencias.length) query = query.in('Id_Agencia', agencias);
    if (campanas.length) query = query.in('id_campania', campanas);
    if (filters.anio.length) query = query.in('Anio', filters.anio);
    if (estados.length === 1) {
      query = query.eq('estado', estados[0] === 'activa');
    }

    return query;
  });

  const productIds = [...new Set(campaignRows.map((row) => Number(row.id_Producto)).filter(Boolean))];
  if (!productIds.length) return [];

  const rows = await fetchInChunks(
    'Productos',
    'id, NombreDelProducto, Id_Cliente',
    'id',
    productIds,
    'id'
  );

  return rows.map((product) => ({
    id: Number(product.id),
    label: product.NombreDelProducto || `Producto ${product.id}`
  }));
};

const loadCampanasOptions = async (filters) => {
  const clientes = specificIds(filters.clientes);
  const agencias = specificIds(filters.agencias);
  const productos = specificIds(filters.productos);
  const estados = specificIds(filters.estadosCampana);

  const rows = await fetchPagedQuery(() => {
    let query = supabase
      .from('Campania')
      .select('id_campania, NombreCampania')
      .order('NombreCampania', { ascending: true });

    if (clientes.length) query = query.in('id_Cliente', clientes);
    if (agencias.length) query = query.in('Id_Agencia', agencias);
    if (productos.length) query = query.in('id_Producto', productos);
    if (filters.anio.length) query = query.in('Anio', filters.anio);
    if (estados.length === 1) {
      query = query.eq('estado', estados[0] === 'activa');
    }

    return query;
  });

  return rows.map((campaign) => ({
    id: Number(campaign.id_campania),
    label: campaign.NombreCampania || `Campaña ${campaign.id_campania}`
  }));
};

const loadProveedoresOptions = async (filters) => {
  const clientes = specificIds(filters.clientes);
  const agencias = specificIds(filters.agencias);
  const campanas = specificIds(filters.campanas);
  const medios = specificIds(filters.medios);

  const hasParentFilter = clientes.length > 0
    || agencias.length > 0
    || campanas.length > 0
    || medios.length > 0
    || filters.anio.length > 0;

  if (!hasParentFilter) {
    const rows = await fetchPagedQuery(() => supabase
      .from('Proveedores')
      .select('id_proveedor, nombreProveedor')
      .order('nombreProveedor', { ascending: true }));

    return rows.map((provider) => ({
      id: Number(provider.id_proveedor),
      label: provider.nombreProveedor || `Proveedor ${provider.id_proveedor}`
    }));
  }

  let campaignContractIds = null;
  if (campanas.length) {
    const rows = await fetchPagedQuery(() => supabase
      .from('alternativa')
      .select('num_contrato')
      .in('id_campania', campanas));

    campaignContractIds = [...new Set(rows.map((row) => Number(row.num_contrato)).filter(Boolean))];
    if (!campaignContractIds.length) return [];
  }

  const contracts = await fetchPagedQuery(() => {
    let query = supabase
      .from('Contratos')
      .select('IdProveedor')
      .order('id', { ascending: true });

    if (clientes.length) query = query.in('IdCliente', clientes);
    if (agencias.length) query = query.in('IdAgencias', agencias);
    if (medios.length) query = query.in('IdMedios', medios);
    if (filters.anio.length) query = query.in('id_Anio', filters.anio);
    if (campaignContractIds) query = query.in('id', campaignContractIds);

    return query;
  });

  const providerIds = [...new Set(contracts.map((contract) => Number(contract.IdProveedor)).filter(Boolean))];
  if (!providerIds.length) return [];

  const rows = await fetchInChunks(
    'Proveedores',
    'id_proveedor, nombreProveedor',
    'id_proveedor',
    providerIds,
    'id_proveedor'
  );

  return rows.map((provider) => ({
    id: Number(provider.id_proveedor),
    label: provider.nombreProveedor || `Proveedor ${provider.id_proveedor}`
  }));
};

const loadMediosOptions = async (filters) => {
  const clientes = specificIds(filters.clientes);
  const agencias = specificIds(filters.agencias);
  const campanas = specificIds(filters.campanas);
  const proveedores = specificIds(filters.proveedores);

  const hasParentFilter = clientes.length > 0
    || agencias.length > 0
    || campanas.length > 0
    || proveedores.length > 0
    || filters.anio.length > 0;

  if (!hasParentFilter) {
    const rows = await fetchPagedQuery(() => supabase
      .from('Medios')
      .select('id, NombredelMedio')
      .order('NombredelMedio', { ascending: true }));

    return rows.map((media) => ({
      id: Number(media.id),
      label: media.NombredelMedio || `Medio ${media.id}`
    }));
  }

  let campaignContractIds = null;
  if (campanas.length) {
    const rows = await fetchPagedQuery(() => supabase
      .from('alternativa')
      .select('num_contrato')
      .in('id_campania', campanas));

    campaignContractIds = [...new Set(rows.map((row) => Number(row.num_contrato)).filter(Boolean))];
    if (!campaignContractIds.length) return [];
  }

  const contracts = await fetchPagedQuery(() => {
    let query = supabase
      .from('Contratos')
      .select('IdMedios')
      .order('id', { ascending: true });

    if (clientes.length) query = query.in('IdCliente', clientes);
    if (agencias.length) query = query.in('IdAgencias', agencias);
    if (proveedores.length) query = query.in('IdProveedor', proveedores);
    if (filters.anio.length) query = query.in('id_Anio', filters.anio);
    if (campaignContractIds) query = query.in('id', campaignContractIds);

    return query;
  });

  const mediaIds = [...new Set(contracts.map((contract) => Number(contract.IdMedios)).filter(Boolean))];
  if (!mediaIds.length) return [];

  const rows = await fetchInChunks(
    'Medios',
    'id, NombredelMedio',
    'id',
    mediaIds,
    'id'
  );

  return rows.map((media) => ({
    id: Number(media.id),
    label: media.NombredelMedio || `Medio ${media.id}`
  }));
};

const loadSoportesOptions = async (filters) => {
  const clientes = specificIds(filters.clientes);
  const agencias = specificIds(filters.agencias);
  const campanas = specificIds(filters.campanas);
  const proveedores = specificIds(filters.proveedores);
  const medios = specificIds(filters.medios);

  const hasParentFilter = clientes.length > 0
    || agencias.length > 0
    || campanas.length > 0
    || proveedores.length > 0
    || medios.length > 0
    || filters.anio.length > 0;

  if (!hasParentFilter) {
    const rows = await fetchPagedQuery(() => supabase
      .from('Soportes')
      .select('id_soporte, nombreIdentficiador, id_proveedor, id_medios')
      .order('nombreIdentficiador', { ascending: true }));

    return rows.map((support) => ({
      id: Number(support.id_soporte),
      label: support.nombreIdentficiador || `Soporte ${support.id_soporte}`
    }));
  }

  let supportIdsFilter = null;
  if (campanas.length) {
    const rows = await fetchPagedQuery(() => supabase
      .from('alternativa')
      .select('id_soporte')
      .in('id_campania', campanas));

    supportIdsFilter = [...new Set(rows.map((row) => Number(row.id_soporte)).filter(Boolean))];
    if (!supportIdsFilter.length) return [];
  }

  let providerIds = proveedores;
  let mediaIds = medios;

  if (!providerIds.length && !mediaIds.length
    && (clientes.length || agencias.length || filters.anio.length > 0)) {
    const contracts = await fetchPagedQuery(() => {
      let query = supabase
        .from('Contratos')
        .select('IdProveedor, IdMedios')
        .order('id', { ascending: true });

      if (clientes.length) query = query.in('IdCliente', clientes);
      if (agencias.length) query = query.in('IdAgencias', agencias);
      if (filters.anio.length) query = query.in('id_Anio', filters.anio);

      return query;
    });

    providerIds = [...new Set(contracts.map((contract) => Number(contract.IdProveedor)).filter(Boolean))];
    mediaIds = [...new Set(contracts.map((contract) => Number(contract.IdMedios)).filter(Boolean))];
    if (!providerIds.length && !mediaIds.length) return [];
  }

  const rows = await fetchPagedQuery(() => {
    let query = supabase
      .from('Soportes')
      .select('id_soporte, nombreIdentficiador, id_proveedor, id_medios')
      .order('nombreIdentficiador', { ascending: true });

    if (providerIds.length) query = query.in('id_proveedor', providerIds);
    if (mediaIds.length) query = query.in('id_medios', mediaIds);
    if (supportIdsFilter) query = query.in('id_soporte', supportIdsFilter);

    return query;
  });

  return rows.map((support) => ({
    id: Number(support.id_soporte),
    label: support.nombreIdentficiador || `Soporte ${support.id_soporte}`
  }));
};

const loadContratosOptions = async (filters) => {
  const clientes = specificIds(filters.clientes);
  const agencias = specificIds(filters.agencias);
  const proveedores = specificIds(filters.proveedores);
  const medios = specificIds(filters.medios);
  const campanas = specificIds(filters.campanas);

  const hasParentFilter = clientes.length > 0
    || agencias.length > 0
    || proveedores.length > 0
    || medios.length > 0
    || campanas.length > 0
    || filters.anio.length > 0;

  const mapRows = (rows) => rows
    .map((contract) => ({
      id: Number(contract.id),
      label: contract.NombreContrato || contract.num_contrato || `Contrato ${contract.id}`
    }))
    .sort((a, b) => a.label.localeCompare(b.label, 'es'));

  if (!hasParentFilter) {
    const rows = await fetchPagedQuery(() => supabase
      .from('Contratos')
      .select('id, NombreContrato, num_contrato')
      .order('id', { ascending: true }));

    return mapRows(rows);
  }

  // Si hay campañas seleccionadas, acotar a los contratos usados por sus alternativas
  let contractIdsFilter = null;
  if (campanas.length) {
    const rows = await fetchPagedQuery(() => supabase
      .from('alternativa')
      .select('num_contrato')
      .in('id_campania', campanas));

    contractIdsFilter = [...new Set(rows.map((row) => Number(row.num_contrato)).filter(Boolean))];
    if (!contractIdsFilter.length) return [];
  }

  const rows = await fetchPagedQuery(() => {
    let query = supabase
      .from('Contratos')
      .select('id, NombreContrato, num_contrato')
      .order('id', { ascending: true });

    if (clientes.length) query = query.in('IdCliente', clientes);
    if (agencias.length) query = query.in('IdAgencias', agencias);
    if (proveedores.length) query = query.in('IdProveedor', proveedores);
    if (medios.length) query = query.in('IdMedios', medios);
    if (contractIdsFilter) query = query.in('id', contractIdsFilter);

    return query;
  });

  return mapRows(rows);
};

const OPTION_LOADERS = {
  clientes: () => loadClientesOptions(),
  anios: () => loadAniosOptions(),
  meses: () => loadMesesOptions(),
  agencias: (filters) => loadAgenciasOptions(filters),
  productos: (filters) => loadProductosOptions(filters),
  campanas: (filters) => loadCampanasOptions(filters),
  proveedores: (filters) => loadProveedoresOptions(filters),
  medios: (filters) => loadMediosOptions(filters),
  soportes: (filters) => loadSoportesOptions(filters),
  contratos: (filters) => loadContratosOptions(filters)
};


const buildDataset = (raw) => {
  const mapBy = (rows, key) => new Map((rows || []).map((row) => [row[key], row]));

  const clientById = mapBy(raw.clientes, 'id_cliente');
  const agencyById = mapBy(raw.agencias, 'id');
  const contractById = mapBy(raw.contratos, 'id');
  const providerById = mapBy(raw.proveedores, 'id_proveedor');
  const paymentMethodById = mapBy(raw.formasDePago, 'id');
  const supportById = mapBy(raw.soportes, 'id_soporte');
  const mediaById = mapBy(raw.medios, 'id');
  const productById = mapBy(raw.productos, 'id');
  const yearById = mapBy(raw.anios, 'id');
  const monthById = mapBy(raw.meses, 'Id');

  const clientName = (id) => {
    const client = clientById.get(id);
    return client?.nombreCliente || client?.razonSocial || (id ? `Cliente ${id}` : 'Sin cliente');
  };

  const agencyName = (id) => {
    const agency = agencyById.get(id);
    return agency?.NombreIdentificador
      || agency?.NombreDeFantasia
      || agency?.RazonSocial
      || (id ? `Agencia ${id}` : 'Sin agencia');
  };

  const campanas = (raw.campanas || []).map((campaign) => ({
    ...campaign,
    clienteId: Number(campaign.id_Cliente) || null,
    agenciaId: Number(campaign.Id_Agencia) || null,
    productoId: Number(campaign.id_Producto) || null,
    estadoActivo: campaign.estado === true || campaign.estado === 'true',
    clienteNombre: clientName(campaign.id_Cliente),
    agenciaNombre: agencyName(campaign.Id_Agencia),
    productoNombre: productById.get(campaign.id_Producto)?.NombreDelProducto || null,
    anioYears: Number(yearById.get(campaign.Anio)?.years) || null
  }));

  const campaignByIdEnriched = mapBy(campanas, 'id_campania');

  const ordenes = (raw.ordenes || []).map((order) => {
    const campaign = campaignByIdEnriched.get(order.id_campania);
    const contract = contractById.get(order.id_contrato);
    const support = supportById.get(order.id_soporte);
    return {
      ...order,
      campanaId: campaign?.id_campania ?? order.id_campania ?? null,
      clienteId: campaign?.clienteId ?? null,
      agenciaId: campaign?.agenciaId ?? null,
      productoId: campaign?.productoId ?? null,
      productoNombre: campaign?.productoNombre || 'Sin producto',
      campaniaEstado: campaign?.estadoActivo ? 'activa' : 'inactiva',
      campaniaAnio: Number(campaign?.Anio) || null,
      campanaNombre: campaign?.NombreCampania || 'Sin campaña',
      clienteNombre: campaign?.clienteNombre || 'Sin cliente',
      agenciaNombre: campaign?.agenciaNombre || 'Sin agencia',
      anioYears: campaign?.anioYears || null,
      proveedorId: Number(contract?.IdProveedor) || null,
      proveedorNombre: providerById.get(contract?.IdProveedor)?.nombreProveedor || 'Sin proveedor',
      soporteId: Number(support?.id_soporte) || null,
      soporteNombre: support?.nombreIdentficiador || 'Sin soporte',
      medioId: Number(support?.id_medios) || null
    };
  });

  const activeOrders = ordenes.filter(isOrderActive);
  const orderByAltId = new Map();

  activeOrders.forEach((order) => {
    extractAlternativeIds(order.alternativas_plan_orden).forEach((id) => {
      orderByAltId.set(id, order);
    });
  });

  const alternativas = [];

  (raw.alternativas || []).forEach((alt) => {
    if (!orderByAltId.has(alt.id)) return;
    if (alt.anulada === true) return;

    const order = orderByAltId.get(alt.id);
    const campaign = campaignByIdEnriched.get(alt.id_campania)
      || campaignByIdEnriched.get(order.id_campania);
    const support = supportById.get(alt.id_soporte) || supportById.get(order.id_soporte);
    const contract = contractById.get(alt.num_contrato) || contractById.get(order.id_contrato);
    const provider = providerById.get(contract?.IdProveedor);
    const media = mediaById.get(alt.medio) || mediaById.get(support?.id_medios);
    const yearYears = Number(yearById.get(alt.anio)?.years) || campaign?.anioYears || null;
    const monthNumber = Number(alt.mes) || null;
    const monthName = monthById.get(alt.mes)?.Nombre || null;
    const monto = firstNumber(alt.total_general, alt.total_bruto, alt.total_neto);

    alternativas.push({
      id: alt.id,
      monto,
      campanaId: campaign?.id_campania ?? order.id_campania ?? null,
      campanaNombre: campaign?.NombreCampania || order.campanaNombre,
      clienteId: campaign?.clienteId ?? null,
      clienteNombre: campaign?.clienteNombre || order.clienteNombre,
      agenciaId: campaign?.agenciaId ?? null,
      agenciaNombre: campaign?.agenciaNombre || order.agenciaNombre,
      productoId: campaign?.productoId ?? null,
      productoNombre: campaign?.productoNombre || order.productoNombre || 'Sin producto',
      campaniaEstado: campaign?.estadoActivo ? 'activa' : 'inactiva',
      proveedorId: Number(provider?.id_proveedor) || null,
      proveedorNombre: provider?.nombreProveedor || 'Sin proveedor',
      soporteId: Number(support?.id_soporte) || null,
      soporteNombre: support?.nombreIdentficiador || order.soporteNombre,
      contratoId: Number(alt.num_contrato) || Number(contract?.id) || null,
      contratoNombre: contract?.NombreContrato || null,
      formaPagoNombre: paymentMethodById.get(Number(contract?.id_FormadePago))?.NombreFormadePago || 'Sin forma de pago',
      medioId: Number(media?.id) || null,
      medioNombre: media?.NombredelMedio || 'Sin medio',
      anioId: Number(alt.anio) || Number(campaign?.Anio) || null,
      mesId: Number(alt.mes) || null,
      anioYears: yearYears,
      mesNombre: monthName,
      periodoLabel: monthName && yearYears ? `${monthName} ${yearYears}` : null,
      periodoSort: (Number(yearYears) || 0) * 100 + (monthNumber || 0),
      orderId: order.id_ordenes_de_comprar
    });
  });

  const campanasActivas = campanas.filter((campaign) => campaign.estado === true || campaign.estado === 'true');
  const clientesConCampanas = new Set(campanas.map((campaign) => campaign.id_Cliente).filter(Boolean));
  const inversionTotal = alternativas.reduce((sum, alt) => sum + alt.monto, 0);
  const anuladas = ordenes.length - activeOrders.length;

  return {
    raw,
    maps: {
      campaignById: campaignByIdEnriched,
      clientById,
      agencyById,
      contractById,
      providerById,
      supportById,
      mediaById,
      productById,
      yearById,
      monthById
    },
    campanas,
    campanasActivas,
    ordenes,
    activeOrders,
    alternativas,
    kpis: {
      inversionTotal,
      ordenesVigentes: activeOrders.length,
      ordenesTotales: ordenes.length,
      ordenesAnuladas: anuladas,
      campanasActivas: campanasActivas.length,
      campanasTotal: campanas.length,
      clientesConCampanas: clientesConCampanas.size,
      clientesTotal: (raw.clientes || []).length,
      proveedoresTotal: (raw.proveedores || []).length,
      mediosTotal: (raw.medios || []).length
    }
  };
};

const applyFilters = (dataset, filters) => {
  if (!dataset) return dataset;

  const normalized = normalizeFilters(filters);
  const yearSet = new Set(specificIds(normalized.anio));
  const monthSet = new Set(specificIds(normalized.meses));
  const clientSet = new Set(specificIds(normalized.clientes));
  const agencySet = new Set(specificIds(normalized.agencias));
  const campaignSet = new Set(specificIds(normalized.campanas));
  const productSet = new Set(specificIds(normalized.productos));
  const providerSet = new Set(specificIds(normalized.proveedores));
  const mediaSet = new Set(specificIds(normalized.medios));
  const supportSet = new Set(specificIds(normalized.soportes));
  const contractSet = new Set(specificIds(normalized.contratos));
  const stateSet = new Set(specificIds(normalized.estadosCampana));

  const hasFilters = yearSet.size > 0
    || monthSet.size > 0
    || clientSet.size > 0
    || agencySet.size > 0
    || campaignSet.size > 0
    || productSet.size > 0
    || providerSet.size > 0
    || mediaSet.size > 0
    || supportSet.size > 0
    || contractSet.size > 0
    || stateSet.size > 0;

  if (!hasFilters) return dataset;

  const altCandidates = dataset.alternativas.filter((alt) => {
    if (clientSet.size && !clientSet.has(Number(alt.clienteId))) return false;
    if (agencySet.size && !agencySet.has(Number(alt.agenciaId))) return false;
    if (campaignSet.size && !campaignSet.has(Number(alt.campanaId))) return false;
    if (productSet.size && !productSet.has(Number(alt.productoId))) return false;
    if (providerSet.size && !providerSet.has(Number(alt.proveedorId))) return false;
    if (mediaSet.size && !mediaSet.has(Number(alt.medioId))) return false;
    if (supportSet.size && !supportSet.has(Number(alt.soporteId))) return false;
    if (contractSet.size && !contractSet.has(Number(alt.contratoId))) return false;
    if (stateSet.size && !stateSet.has(alt.campaniaEstado)) return false;
    if (yearSet.size && !yearSet.has(Number(alt.anioId))) return false;
    if (monthSet.size && !monthSet.has(Number(alt.mesId))) return false;
    return true;
  });

  const altCampaignIds = new Set(
    altCandidates.map((alt) => Number(alt.campanaId)).filter((id) => Number.isFinite(id) && id > 0)
  );
  const altOrderIds = new Set(
    altCandidates.map((alt) => Number(alt.orderId)).filter((id) => Number.isFinite(id) && id > 0)
  );
  const needsAlternativeMatch = monthSet.size > 0
    || providerSet.size > 0
    || mediaSet.size > 0
    || supportSet.size > 0;

  const campanas = dataset.campanas.filter((campaign) => {
    if (clientSet.size && !clientSet.has(Number(campaign.clienteId))) return false;
    if (agencySet.size && !agencySet.has(Number(campaign.agenciaId))) return false;
    if (productSet.size && !productSet.has(Number(campaign.productoId))) return false;
    if (campaignSet.size && !campaignSet.has(Number(campaign.id_campania))) return false;
    if (stateSet.size && !stateSet.has(campaign.estadoActivo ? 'activa' : 'inactiva')) return false;
    if (yearSet.size && !yearSet.has(Number(campaign.Anio)) && !altCampaignIds.has(Number(campaign.id_campania))) return false;
    if (needsAlternativeMatch && !altCampaignIds.has(Number(campaign.id_campania))) return false;
    return true;
  });

  const allowedCampaignIds = new Set(
    campanas.map((campaign) => Number(campaign.id_campania)).filter((id) => Number.isFinite(id) && id > 0)
  );

  const ordenes = dataset.ordenes.filter((order) => {
    if (!allowedCampaignIds.has(Number(order.campanaId))) return false;
    if (clientSet.size && !clientSet.has(Number(order.clienteId))) return false;
    if (campaignSet.size && !campaignSet.has(Number(order.campanaId))) return false;
    if (yearSet.size && !yearSet.has(Number(order.campaniaAnio)) && !altOrderIds.has(Number(order.id_ordenes_de_comprar))) return false;
    if (needsAlternativeMatch && !altOrderIds.has(Number(order.id_ordenes_de_comprar))) return false;
    return true;
  });

  const orderIds = new Set(
    ordenes.map((order) => Number(order.id_ordenes_de_comprar)).filter((id) => Number.isFinite(id) && id > 0)
  );
  const alternativas = altCandidates.filter((alt) => (
    allowedCampaignIds.has(Number(alt.campanaId)) && orderIds.has(Number(alt.orderId))
  ));
  const activeOrders = ordenes.filter(isOrderActive);
  const campanasActivas = campanas.filter((campaign) => campaign.estadoActivo);
  const clientesConCampanas = new Set(campanas.map((campaign) => campaign.clienteId).filter(Boolean)).size;
  const inversionTotal = alternativas.reduce((sum, alt) => sum + alt.monto, 0);

  return {
    ...dataset,
    filters: normalized,
    campanas,
    campanasActivas,
    ordenes,
    activeOrders,
    alternativas,
    kpis: {
      ...dataset.kpis,
      inversionTotal,
      ordenesVigentes: activeOrders.length,
      ordenesTotales: ordenes.length,
      ordenesAnuladas: ordenes.length - activeOrders.length,
      campanasActivas: campanasActivas.length,
      campanasTotal: campanas.length,
      clientesConCampanas
    }
  };
};

const getKpiData = (key, dataset) => {
  const kpis = dataset?.kpis;
  if (!kpis) return { formatted: '—', hint: 'Sin datos disponibles' };

  switch (key) {
    case 'kpi_inversion_total':
      return {
        formatted: fmtCurrency(kpis.inversionTotal),
        hint: `${pluralize(dataset.alternativas.length, 'línea de alternativa', 'líneas de alternativa')} en órdenes vigentes`
      };
    case 'kpi_ordenes_vigentes':
      return {
        formatted: fmtNumber(kpis.ordenesVigentes),
        hint: `${pluralize(kpis.ordenesTotales, 'orden registrada', 'órdenes registradas')} en total`
      };
    case 'kpi_ordenes_totales':
      return {
        formatted: fmtNumber(kpis.ordenesTotales),
        hint: `${pluralize(kpis.ordenesAnuladas, 'anulada o reemplazada', 'anuladas o reemplazadas')}`
      };
    case 'kpi_ticket_promedio': {
      const average = kpis.ordenesVigentes > 0 ? kpis.inversionTotal / kpis.ordenesVigentes : 0;
      return {
        formatted: fmtCurrency(average),
        hint: `Calculado sobre ${pluralize(kpis.ordenesVigentes, 'orden vigente', 'órdenes vigentes')}`
      };
    }
    case 'kpi_campanas_activas':
      return {
        formatted: fmtNumber(kpis.campanasActivas),
        hint: `${pluralize(kpis.campanasTotal, 'campaña registrada', 'campañas registradas')} en total`
      };
    case 'kpi_clientes_con_campanas':
      return {
        formatted: fmtNumber(kpis.clientesConCampanas),
        hint: `${pluralize(kpis.clientesTotal, 'cliente', 'clientes')} en el maestro`
      };
    case 'kpi_proveedores_total':
      return {
        formatted: fmtNumber(kpis.proveedoresTotal),
        hint: `${pluralize(kpis.mediosTotal, 'medio registrado', 'medios registrados')}`
      };
    default:
      return { formatted: '—', hint: '' };
  }
};

const getSeriesData = (key, dataset) => {
  if (!dataset) return [];

  switch (key) {
    case 'top_clientes_inversion':
      return groupSum(dataset.alternativas, (alt) => alt.clienteNombre, (alt) => alt.monto);
    case 'top_agencias_inversion':
      return groupSum(dataset.alternativas, (alt) => alt.agenciaNombre, (alt) => alt.monto);
    case 'top_campanas_inversion':
      return groupSum(dataset.alternativas, (alt) => alt.campanaNombre, (alt) => alt.monto);
    case 'top_proveedores_inversion':
      return groupSum(dataset.alternativas, (alt) => alt.proveedorNombre, (alt) => alt.monto);
    case 'top_soportes_inversion':
      return groupSum(dataset.alternativas, (alt) => alt.soporteNombre, (alt) => alt.monto);
    case 'top_contratos_inversion':
      return groupSum(dataset.alternativas, (alt) => alt.contratoNombre, (alt) => alt.monto);
    case 'contratos_por_forma_pago':
      return groupSum(dataset.alternativas, (alt) => alt.formaPagoNombre, (alt) => alt.monto);
    case 'top_medios_inversion':
      return groupSum(dataset.alternativas, (alt) => alt.medioNombre, (alt) => alt.monto);
    case 'inversion_por_mes':
      return groupPeriod(
        dataset.alternativas,
        (alt) => alt.periodoLabel,
        (alt) => alt.periodoSort
      );
    case 'clientes_mas_campanas':
      return groupCount(dataset.campanas, (campaign) => campaign.clienteNombre);
    case 'clientes_mas_campanas_activas':
      return groupCount(dataset.campanasActivas, (campaign) => campaign.clienteNombre);
    case 'campanas_mayor_presupuesto':
      return groupSum(
        dataset.campanas,
        (campaign) => campaign.NombreCampania || 'Sin nombre',
        (campaign) => campaign.Presupuesto
      );
    case 'campanas_por_estado':
      return groupCount(
        dataset.campanas,
        (campaign) => (campaign.estado === true || campaign.estado === 'true' ? 'Activas' : 'Inactivas')
      );
    case 'productos_mayor_presupuesto':
      return groupSum(
        dataset.campanas.filter((campaign) => campaign.productoNombre),
        (campaign) => campaign.productoNombre,
        (campaign) => campaign.Presupuesto
      );
    case 'ordenes_por_estado':
      return groupCount(
        dataset.ordenes,
        (order) => {
          const estado = String(order.estado ?? '').trim();
          if (!estado) return 'Sin estado';
          return `${estado.charAt(0).toUpperCase()}${estado.slice(1)}`;
        }
      );
    case 'ordenes_por_mes': {
      const map = new Map();
      dataset.activeOrders.forEach((order) => {
        const rawDate = order.fechaCreacion || order.created_at;
        const label = monthNameFromDate(rawDate);
        if (!label) return;
        const sortKey = monthSortFromDate(rawDate);
        const current = map.get(label) || { label, value: 0, sortKey };
        current.value += 1;
        map.set(label, current);
      });
      return [...map.values()]
        .sort((a, b) => a.sortKey - b.sortKey)
        .map(({ label, value }) => ({ label, value }));
    }
    case 'ordenes_por_cliente':
      return groupCount(dataset.activeOrders, (order) => order.clienteNombre);
    default:
      return [];
  }
};

const evaluateWidget = (widget, dataset) => {
  const source = SOURCE_MAP[widget.sourceKey] || SOURCES[0];
  if (source.kind === 'kpi') {
    return { source, kind: 'kpi', ...getKpiData(source.key, dataset) };
  }

  const allRows = getSeriesData(source.key, dataset);
  const limit = Number(widget.limit) || source.defaultLimit || 10;
  const rows = allRows.slice(0, limit);

  return {
    source,
    kind: 'series',
    rows,
    total: allRows.reduce((sum, row) => sum + (Number(row.value) || 0), 0),
    hiddenCount: Math.max(0, allRows.length - rows.length)
  };
};

const buildBarConfig = (rows, unit, vertical = false) => {
  const valueAxis = {
    beginAtZero: true,
    grid: { color: '#eef1f5' },
    ticks: {
      callback: (value) => fmtByUnitShort(value, unit),
      font: { size: 10 }
    }
  };

  const categoryAxis = {
    grid: { display: false },
    ticks: {
      autoSkip: vertical,
      maxRotation: vertical ? 45 : 0,
      minRotation: 0,
      font: { size: 11 },
      callback: (value, index) => truncate(
        rows[index]?.label ?? value,
        vertical ? 18 : 24
      )
    }
  };

  return {
    data: {
      labels: rows.map((row) => row.label),
      datasets: [
        {
          label: unit === 'currency' ? 'Inversión' : 'Cantidad',
          data: rows.map((row) => row.value),
          backgroundColor: rows.map((_, index) => PALETTE[index % PALETTE.length]),
          borderRadius: 6,
          maxBarThickness: 30
        }
      ]
    },
    options: {
      indexAxis: vertical ? 'x' : 'y',
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 350 },
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (context) => fmtByUnit(context.raw, unit),
            title: (items) => {
              const index = items?.[0]?.dataIndex ?? 0;
              return rows[index]?.label || '';
            }
          }
        }
      },
      scales: vertical
        ? { x: categoryAxis, y: valueAxis }
        : { x: valueAxis, y: categoryAxis }
    }
  };
};

const buildPieConfig = (rows, unit) => ({
  data: {
    labels: rows.map((row) => row.label),
    datasets: [
      {
        data: rows.map((row) => row.value),
        backgroundColor: rows.map((_, index) => PALETTE[index % PALETTE.length]),
        borderColor: '#ffffff',
        borderWidth: 2,
        hoverOffset: 6
      }
    ]
  },
  options: {
    responsive: true,
    maintainAspectRatio: false,
    cutout: '56%',
    animation: { duration: 350 },
    plugins: {
      legend: { display: false },
      tooltip: {
        callbacks: {
          label: (context) => {
            const value = context.raw;
            const total = context.dataset.data.reduce((sum, item) => sum + (Number(item) || 0), 0);
            const share = total > 0 ? ((Number(value) / total) * 100).toFixed(1) : '0.0';
            return `${fmtByUnit(value, unit)} (${share}%)`;
          }
        }
      }
    }
  }
});

const WidgetBody = ({ widget, dataset }) => {
  const payload = useMemo(() => evaluateWidget(widget, dataset), [widget, dataset]);
  const source = payload.source;
  const unit = source.unit || 'number';

  if (!dataset) {
    return (
      <Box display="flex" alignItems="center" justifyContent="center" flex={1}>
        <Typography variant="body2" color="text.secondary">Sin datos cargados.</Typography>
      </Box>
    );
  }

  if (payload.kind === 'kpi') {
    return (
      <Box display="flex" flexDirection="column" justifyContent="center" flex={1} minWidth={0}>
        <div className="rp-kpi-value">{payload.formatted}</div>
      </Box>
    );
  }

  const rows = payload.rows || [];

  if (!rows.length) {
    return (
      <Box display="flex" alignItems="center" justifyContent="center" flex={1}>
        <Typography variant="body2" color="text.secondary">
          No hay datos para este indicador con los filtros actuales.
        </Typography>
      </Box>
    );
  }

  if (widget.viz === 'table') {
    return (
      <TableContainer sx={{ maxHeight: 340 }}>
        <Table size="small" stickyHeader>
          <TableHead>
            <TableRow>
              <TableCell width={36}>#</TableCell>
              <TableCell>Nombre</TableCell>
              <TableCell align="right">Monto / Cantidad</TableCell>
              <TableCell align="right" width={64}>%</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.map((row, index) => {
              const share = payload.total > 0 ? (row.value / payload.total) * 100 : 0;
              return (
                <TableRow key={`${row.label}-${index}`} hover>
                  <TableCell sx={{ color: 'text.secondary' }}>{index + 1}</TableCell>
                  <TableCell title={row.label}>{truncate(row.label, 42)}</TableCell>
                  <TableCell align="right" className="rp-table-value">
                    {fmtByUnit(row.value, unit)}
                  </TableCell>
                  <TableCell align="right" className="rp-table-value">
                    {share.toFixed(1)}%
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </TableContainer>
    );
  }

  if (widget.viz === 'pie') {
    const pieConfig = buildPieConfig(rows, unit);
    return (
      <Box flex={1} display="flex" flexDirection="column">
        <Box className="rp-chart-wrap" sx={{ height: 210, minHeight: 210 }}>
          <Doughnut data={pieConfig.data} options={pieConfig.options} />
        </Box>
        <div className="rp-legend">
          {rows.map((row, index) => {
            const share = payload.total > 0 ? (row.value / payload.total) * 100 : 0;
            return (
              <div className="rp-legend-row" key={`${row.label}-${index}`}>
                <span
                  className="rp-legend-dot"
                  style={{ backgroundColor: PALETTE[index % PALETTE.length] }}
                />
                <span className="rp-legend-label" title={row.label}>{row.label}</span>
                <span className="rp-legend-value">
                  {fmtByUnit(row.value, unit)} · {share.toFixed(1)}%
                </span>
              </div>
            );
          })}
        </div>
      </Box>
    );
  }

  const vertical = source.key === 'inversion_por_mes' || source.key === 'ordenes_por_mes';
  const barConfig = buildBarConfig(rows, unit, vertical);
  const chartHeight = vertical ? 320 : Math.min(560, Math.max(230, rows.length * 38));

  return (
    <Box flex={1} display="flex" flexDirection="column" minWidth={0}>
      <Box className="rp-chart-wrap" sx={{ height: chartHeight, minHeight: vertical ? 320 : 230 }}>
        <Bar data={barConfig.data} options={barConfig.options} />
      </Box>
      {payload.hiddenCount > 0 && (
        <Typography variant="caption" color="text.secondary" sx={{ mt: 1 }}>
          Mostrando {rows.length} de {rows.length + payload.hiddenCount} categorías.
        </Typography>
      )}
    </Box>
  );
};

const WidgetCard = ({
  widget,
  dataset,
  editing,
  isDragging,
  isOver,
  onEdit,
  onDelete,
  onDuplicate,
  onResize,
  onMove,
  onDragStart,
  onDragEnter,
  onDrop,
  onDragEnd
}) => {
  const source = SOURCE_MAP[widget.sourceKey] || SOURCES[0];
  const classes = [
    'rp-widget',
    `rp-widget--${widget.size}`,
    widget.viz === 'kpi' ? 'rp-widget--kpi' : '',
    isDragging ? 'rp-widget--dragging' : '',
    isOver ? 'rp-widget--over' : ''
  ].filter(Boolean).join(' ');

  return (
    <div
      className={classes}
      draggable={editing}
      onDragStart={(event) => {
        event.dataTransfer.effectAllowed = 'move';
        onDragStart(widget.id);
      }}
      onDragEnter={() => onDragEnter(widget.id)}
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault();
        onDrop(widget.id);
      }}
      onDragEnd={onDragEnd}
    >
      <div className="rp-widget-head">
        {editing && (
          <span className="rp-widget-handle" title="Arrastra para reordenar">
            <DragIndicatorIcon fontSize="small" />
          </span>
        )}
        <div className="rp-widget-title">
          <Tooltip title={source.description} arrow>
            <span className="rp-widget-icon">
              <SourceIcon name={source.icon} fontSize="small" sx={{ color: '#4F46E5' }} />
            </span>
          </Tooltip>
          <Typography component="h6" variant="subtitle2" noWrap title={widget.title}>
            {widget.title}
          </Typography>
        </div>
        {editing && (
          <div className="rp-widget-actions">
            <Tooltip title="Mover a la izquierda">
              <IconButton size="small" onClick={() => onMove(widget.id, -1)}>
                <ChevronLeftIcon fontSize="small" />
              </IconButton>
            </Tooltip>
            <Tooltip title="Mover a la derecha">
              <IconButton size="small" onClick={() => onMove(widget.id, 1)}>
                <ChevronRightIcon fontSize="small" />
              </IconButton>
            </Tooltip>
            <Tooltip title={`Tamaño: ${sizeLabel[widget.size]} (clic para cambiar)`}>
              <IconButton size="small" onClick={() => onResize(widget.id)}>
                <TuneIcon fontSize="small" />
              </IconButton>
            </Tooltip>
            <Tooltip title="Editar widget">
              <IconButton size="small" onClick={() => onEdit(widget)}>
                <EditIcon fontSize="small" />
              </IconButton>
            </Tooltip>
            <Tooltip title="Duplicar widget">
              <IconButton size="small" onClick={() => onDuplicate(widget)}>
                <ContentCopyIcon fontSize="small" />
              </IconButton>
            </Tooltip>
            <Tooltip title="Eliminar widget">
              <IconButton size="small" color="error" onClick={() => onDelete(widget)}>
                <DeleteIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          </div>
        )}
      </div>

      <WidgetBody widget={widget} dataset={dataset} />

      {widget.viz !== 'kpi' && (
        <Typography variant="caption" color="text.secondary" sx={{ mt: 1 }}>
          {vizLabel[widget.viz] || widget.viz} · {source.category} · Top {widget.limit}
        </Typography>
      )}
    </div>
  );
};

const ReportePersonalizado = () => {
  const [store, setStore] = useState({ dashboards: [], activeId: '' });
  const [loadingReports, setLoadingReports] = useState(true);
  const [dataset, setDataset] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [lastUpdated, setLastUpdated] = useState(null);
  const [options, setOptions] = useState({
    clientes: [],
    agencias: [],
    anios: [],
    meses: [],
    campanas: [],
    productos: [],
    proveedores: [],
    medios: [],
    soportes: [],
    contratos: []
  });
  const [optionsLoading, setOptionsLoading] = useState({});
  const [editing, setEditing] = useState(false);
  const [dragId, setDragId] = useState(null);
  const [overId, setOverId] = useState(null);
  const [widgetDialog, setWidgetDialog] = useState(null);
  const [widgetForm, setWidgetForm] = useState({
    sourceKey: 'top_clientes_inversion',
    title: '',
    viz: 'bar',
    size: 'md',
    limit: 10
  });
  const [nameDialog, setNameDialog] = useState(null);
  const [snack, setSnack] = useState('');
  const optionsLoadedRef = useRef({});
  const optionsLoadingRef = useRef({});
  const optionsRequestRef = useRef({});
  const dataRequestRef = useRef(0);
  const reportsReadyRef = useRef(false);
  const lastSavedRef = useRef('');
  const currentUserId = getCurrentUser()?.id_usuario ?? null;

  useEffect(() => {
    let cancelled = false;

    const initializeReports = async () => {
      const user = getCurrentUser();
      if (!user?.id_usuario) {
        if (!cancelled) {
          setStore({ dashboards: [], activeId: '' });
          reportsReadyRef.current = true;
        }
        return;
      }

      const { legacy, activeId: storedActiveId } = readLocalState();

      try {
        const { data, error: fetchError } = await supabase
          .from('reportes_personalizados')
          .select('id, nombre, widgets, filtros, created_at, updated_at')
          .eq('id_usuario', user.id_usuario)
          .order('orden', { ascending: true });

        if (fetchError) throw fetchError;

        let dashboards = (data || [])
          .map((row) => normalizeDashboard(rowToDashboard(row)))
          .filter(Boolean)
          .map(withNewDefaultWidgets);

        if (!dashboards.length && legacy?.dashboards?.length) {
          const legacyDashboards = legacy.dashboards
            .map(normalizeDashboard)
            .filter(Boolean)
            .map(withNewDefaultWidgets);

          if (legacyDashboards.length) {
            const rows = legacyDashboards.map((dashboard, index) => (
              dashboardToRow(dashboard, user.id_usuario, index)
            ));
            const { error: migrateError } = await supabase
              .from('reportes_personalizados')
              .insert(rows);
            if (migrateError) throw migrateError;
            dashboards = legacyDashboards;
          }
        }

        if (!dashboards.length) {
          const dashboard = createDashboard('Mi primer reporte');
          const { error: createError } = await supabase
            .from('reportes_personalizados')
            .insert(dashboardToRow(dashboard, user.id_usuario, 0));
          if (createError) throw createError;
          dashboards = [dashboard];
        }

        if (cancelled) return;

        const activeId = dashboards.some((dashboard) => dashboard.id === storedActiveId)
          ? storedActiveId
          : dashboards[0].id;
        const active = dashboards.find((dashboard) => dashboard.id === activeId);
        lastSavedRef.current = active
          ? JSON.stringify({
            id: active.id,
            nombre: active.nombre,
            widgets: active.widgets || [],
            filtros: normalizeFilters(active.filters)
          })
          : '';
        reportsReadyRef.current = true;
        setStore({ dashboards, activeId });
      } catch (err) {
        if (cancelled) return;
        console.error('No se pudieron cargar los reportes personalizados:', err);
        const fallbackDashboards = legacy?.dashboards?.length
          ? legacy.dashboards.map(normalizeDashboard).filter(Boolean).map(withNewDefaultWidgets)
          : [createDashboard('Mi primer reporte')];
        const activeId = fallbackDashboards.some((dashboard) => dashboard.id === storedActiveId)
          ? storedActiveId
          : fallbackDashboards[0].id;
        reportsReadyRef.current = false;
        setStore({ dashboards: fallbackDashboards, activeId });
        setSnack('No se pudieron cargar los reportes desde Supabase. Se muestra la copia local.');
      } finally {
        if (!cancelled) setLoadingReports(false);
      }
    };

    initializeReports();
    return () => {
      cancelled = true;
    };
  }, []);

  const activeDashboard = useMemo(
    () => store.dashboards.find((dashboard) => dashboard.id === store.activeId) || store.dashboards[0] || null,
    [store]
  );

  const widgets = activeDashboard?.widgets || [];
  const activeFilters = activeDashboard?.filters;

  const filteredDataset = useMemo(
    () => applyFilters(dataset, activeFilters),
    [dataset, activeFilters]
  );

  const filterOptions = options;

  const selectedAnios = buildSelectedOptions(filterOptions.anios, activeFilters?.anio, 'Todos');
  const selectedClientes = buildSelectedOptions(filterOptions.clientes, activeFilters?.clientes, 'Todos');
  const selectedAgencias = buildSelectedOptions(filterOptions.agencias, activeFilters?.agencias, 'Todas');
  const selectedMeses = buildSelectedOptions(filterOptions.meses, activeFilters?.meses, 'Todos');
  const selectedCampanas = buildSelectedOptions(filterOptions.campanas, activeFilters?.campanas, 'Todas');
  const selectedProductos = buildSelectedOptions(filterOptions.productos, activeFilters?.productos, 'Todos');
  const selectedProveedores = buildSelectedOptions(filterOptions.proveedores, activeFilters?.proveedores, 'Todos');
  const selectedMedios = buildSelectedOptions(filterOptions.medios, activeFilters?.medios, 'Todos');
  const selectedSoportes = buildSelectedOptions(filterOptions.soportes, activeFilters?.soportes, 'Todos');
  const selectedContratos = buildSelectedOptions(filterOptions.contratos, activeFilters?.contratos, 'Todos');
  const selectedEstados = buildSelectedOptions(
    CAMPANA_ESTADO_OPTIONS,
    activeFilters?.estadosCampana,
    'Todos'
  );

  const filterCount = [
    'anio',
    'clientes',
    'agencias',
    'meses',
    'campanas',
    'productos',
    'proveedores',
    'medios',
    'soportes',
    'contratos',
    'estadosCampana'
  ].reduce((total, key) => total + (activeFilters?.[key]?.length || 0), 0);

  const filterSummaryParts = [];
  if (selectedAnios.length) {
    filterSummaryParts.push(`Años: ${selectedAnios.map((option) => option.label).join(', ')}`);
  }
  if (selectedMeses.length) {
    filterSummaryParts.push(`Meses: ${summarizeNames(selectedMeses.map((option) => option.label))}`);
  }
  if (selectedClientes.length) {
    filterSummaryParts.push(`Clientes: ${summarizeNames(selectedClientes.map((option) => option.label))}`);
  }
  if (selectedAgencias.length) {
    filterSummaryParts.push(`Agencias: ${summarizeNames(selectedAgencias.map((option) => option.label))}`);
  }
  if (selectedProductos.length) {
    filterSummaryParts.push(`Productos: ${summarizeNames(selectedProductos.map((option) => option.label))}`);
  }
  if (selectedCampanas.length) {
    filterSummaryParts.push(`Campañas: ${summarizeNames(selectedCampanas.map((option) => option.label))}`);
  }
  if (selectedProveedores.length) {
    filterSummaryParts.push(`Proveedores: ${summarizeNames(selectedProveedores.map((option) => option.label))}`);
  }
  if (selectedMedios.length) {
    filterSummaryParts.push(`Medios: ${summarizeNames(selectedMedios.map((option) => option.label))}`);
  }
  if (selectedSoportes.length) {
    filterSummaryParts.push(`Soportes: ${summarizeNames(selectedSoportes.map((option) => option.label))}`);
  }
  if (selectedContratos.length) {
    filterSummaryParts.push(`Contratos: ${summarizeNames(selectedContratos.map((option) => option.label))}`);
  }
  if (selectedEstados.length) {
    filterSummaryParts.push(`Estado campaña: ${selectedEstados.map((option) => option.label).join(', ')}`);
  }

  const filterSummary = filterSummaryParts.length
    ? filterSummaryParts.join(' · ')
    : 'Sin filtros seleccionados: elige filtros para consultar datos.';

  const filterSignature = useMemo(
    () => JSON.stringify(normalizeFilters(activeFilters)),
    [activeFilters]
  );

  const loadDashboard = useCallback(async (filters) => {
    const normalized = normalizeFilters(filters);

    if (!hasActiveFilters(normalized)) {
      dataRequestRef.current += 1;
      setDataset(null);
      setLoading(false);
      setError('');
      setLastUpdated(null);
      return;
    }

    const requestId = dataRequestRef.current + 1;
    dataRequestRef.current = requestId;
    setLoading(true);
    setError('');

    try {
      const raw = await fetchFilteredRaw(normalized);
      if (dataRequestRef.current !== requestId) return;
      setDataset(raw ? buildDataset(raw) : null);
      setLastUpdated(nowIso());
    } catch (err) {
      if (dataRequestRef.current !== requestId) return;
      console.error('Error al cargar los datos filtrados del reporte:', err);
      setError(err?.message || 'No se pudieron cargar los datos del reporte.');
      setDataset(null);
    } finally {
      if (dataRequestRef.current === requestId) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const normalized = normalizeFilters(activeFilters);

    if (!hasActiveFilters(normalized)) {
      dataRequestRef.current += 1;
      setDataset(null);
      setLoading(false);
      setError('');
      setLastUpdated(null);
      return undefined;
    }

    const timeout = setTimeout(() => {
      loadDashboard(normalized);
    }, 450);

    return () => clearTimeout(timeout);
  }, [filterSignature, activeFilters, activeDashboard?.id, loadDashboard]);

  const refreshData = useCallback(() => {
    const normalized = normalizeFilters(activeFilters);
    if (!hasActiveFilters(normalized)) {
      setSnack('Selecciona al menos un filtro para consultar datos.');
      return;
    }
    loadDashboard(normalized);
  }, [activeFilters, loadDashboard]);

  const ensureOptions = useCallback(async (kind, force = false) => {
    const loader = OPTION_LOADERS[kind];
    if (!loader) return;
    if (!force && (optionsLoadedRef.current[kind] || optionsLoadingRef.current[kind])) return;

    const token = makeId();
    optionsRequestRef.current[kind] = token;
    optionsLoadingRef.current[kind] = true;
    setOptionsLoading((prev) => ({ ...prev, [kind]: true }));

    try {
      const items = await loader(normalizeFilters(activeFilters || emptyFilters()));
      if (optionsRequestRef.current[kind] !== token) return;

      optionsLoadedRef.current[kind] = true;
      setOptions((prev) => ({ ...prev, [kind]: items }));
    } catch (err) {
      if (optionsRequestRef.current[kind] !== token) return;
      console.error(`No se pudieron cargar las opciones de ${kind}:`, err);
      setOptions((prev) => ({ ...prev, [kind]: [] }));
    } finally {
      if (optionsRequestRef.current[kind] === token) {
        optionsLoadingRef.current[kind] = false;
        setOptionsLoading((prev) => ({ ...prev, [kind]: false }));
      }
    }
  }, [activeFilters]);

  useEffect(() => {
    const dependent = ['agencias', 'productos', 'campanas', 'proveedores', 'medios', 'soportes', 'contratos'];
    dependent.forEach((kind) => {
      optionsLoadedRef.current[kind] = false;
      optionsRequestRef.current[kind] = null;
      optionsLoadingRef.current[kind] = false;
    });
    setOptionsLoading((prev) => {
      const next = { ...prev };
      dependent.forEach((kind) => {
        next[kind] = false;
      });
      return next;
    });
  }, [filterSignature]);

  useEffect(() => {
    const normalized = normalizeFilters(activeFilters);

    if (normalized.clientes.length) ensureOptions('clientes');
    if (normalized.anio.length) ensureOptions('anios');
    if (normalized.meses.length) ensureOptions('meses');
    if (normalized.agencias.length) ensureOptions('agencias');
    if (normalized.campanas.length) ensureOptions('campanas');
    if (normalized.productos.length) ensureOptions('productos');
    if (normalized.proveedores.length) ensureOptions('proveedores');
    if (normalized.medios.length) ensureOptions('medios');
    if (normalized.soportes.length) ensureOptions('soportes');
  }, [filterSignature, activeFilters, ensureOptions]);

  useEffect(() => {
    if (loadingReports || !reportsReadyRef.current) return;
    try {
      localStorage.setItem(getStorageKey(), JSON.stringify({ activeId: store.activeId }));
    } catch (err) {
      console.warn('No se pudo guardar el reporte activo:', err);
    }
  }, [store.activeId, loadingReports]);

  useEffect(() => {
    if (!reportsReadyRef.current || loadingReports || !currentUserId || !activeDashboard) return undefined;

    const payload = {
      nombre: activeDashboard.nombre || 'Mi reporte',
      widgets: activeDashboard.widgets || [],
      filtros: normalizeFilters(activeDashboard.filters),
      updated_at: nowIso()
    };
    const signature = JSON.stringify({
      id: activeDashboard.id,
      nombre: payload.nombre,
      widgets: payload.widgets,
      filtros: payload.filtros
    });
    if (lastSavedRef.current === signature) return undefined;

    const timeout = setTimeout(async () => {
      const { error: saveError } = await supabase
        .from('reportes_personalizados')
        .update(payload)
        .eq('id', activeDashboard.id)
        .eq('id_usuario', currentUserId);

      if (saveError) {
        console.error('No se pudo guardar el reporte personalizado:', saveError);
        setSnack('No se pudo guardar el reporte personalizado.');
        return;
      }
      lastSavedRef.current = signature;
    }, 600);

    return () => clearTimeout(timeout);
  }, [activeDashboard, currentUserId, loadingReports]);

  const updateActiveDashboard = useCallback((updater) => {
    setStore((prev) => ({
      ...prev,
      dashboards: prev.dashboards.map((dashboard) => (
        dashboard.id === prev.activeId
          ? { ...updater(dashboard), updatedAt: nowIso() }
          : dashboard
      ))
    }));
  }, []);

  const updateWidgets = useCallback((updater) => {
    updateActiveDashboard((dashboard) => ({
      ...dashboard,
      widgets: updater(dashboard.widgets || [])
    }));
  }, [updateActiveDashboard]);

  const handleSelectDashboard = (id) => {
    setStore((prev) => ({ ...prev, activeId: id }));
  };

  const handleOpenNewDashboard = () => {
    setNameDialog({
      mode: 'new',
      nombre: `Reporte ${store.dashboards.length + 1}`
    });
  };

  const handleOpenRenameDashboard = () => {
    if (!activeDashboard) return;
    setNameDialog({ mode: 'rename', nombre: activeDashboard.nombre });
  };

  const handleSubmitDashboardName = async () => {
    if (!nameDialog) return;
    const nombre = String(nameDialog.nombre || '').trim();
    if (!nombre) return;

    const user = getCurrentUser();
    if (!user?.id_usuario) {
      setSnack('No se pudo identificar al usuario para guardar el reporte.');
      return;
    }

    if (nameDialog.mode === 'new') {
      const dashboard = createDashboard(nombre);
      const { error: createError } = await supabase
        .from('reportes_personalizados')
        .insert(dashboardToRow(dashboard, user.id_usuario, store.dashboards.length));

      if (createError) {
        console.error('No se pudo crear el reporte personalizado:', createError);
        setSnack('No se pudo crear el reporte personalizado.');
        return;
      }

      lastSavedRef.current = JSON.stringify({
        id: dashboard.id,
        nombre: dashboard.nombre,
        widgets: dashboard.widgets,
        filtros: normalizeFilters(dashboard.filters)
      });
      setStore((prev) => ({
        dashboards: [...prev.dashboards, dashboard],
        activeId: dashboard.id
      }));
      setEditing(true);
      setSnack('Reporte creado');
    } else if (activeDashboard) {
      const { error: renameError } = await supabase
        .from('reportes_personalizados')
        .update({ nombre, updated_at: nowIso() })
        .eq('id', activeDashboard.id)
        .eq('id_usuario', user.id_usuario);

      if (renameError) {
        console.error('No se pudo renombrar el reporte personalizado:', renameError);
        setSnack('No se pudo renombrar el reporte personalizado.');
        return;
      }

      lastSavedRef.current = JSON.stringify({
        id: activeDashboard.id,
        nombre,
        widgets: activeDashboard.widgets || [],
        filtros: normalizeFilters(activeDashboard.filters)
      });
      updateActiveDashboard((dashboard) => ({ ...dashboard, nombre }));
      setSnack('Nombre actualizado');
    }

    setNameDialog(null);
  };

  const handleDuplicateDashboard = async () => {
    if (!activeDashboard) return;

    const user = getCurrentUser();
    if (!user?.id_usuario) {
      setSnack('No se pudo identificar al usuario para guardar el reporte.');
      return;
    }

    const copy = {
      ...activeDashboard,
      id: makeId(),
      nombre: `${activeDashboard.nombre} (copia)`,
      widgets: (activeDashboard.widgets || []).map((widget) => ({ ...widget, id: makeId() })),
      filters: normalizeFilters(activeDashboard.filters),
      createdAt: nowIso(),
      updatedAt: nowIso()
    };

    const { error: duplicateError } = await supabase
      .from('reportes_personalizados')
      .insert(dashboardToRow(copy, user.id_usuario, store.dashboards.length));

    if (duplicateError) {
      console.error('No se pudo duplicar el reporte personalizado:', duplicateError);
      setSnack('No se pudo duplicar el reporte personalizado.');
      return;
    }

    lastSavedRef.current = JSON.stringify({
      id: copy.id,
      nombre: copy.nombre,
      widgets: copy.widgets || [],
      filtros: copy.filters
    });
    setStore((prev) => ({
      dashboards: [...prev.dashboards, copy],
      activeId: copy.id
    }));
    setSnack('Reporte duplicado');
  };

  const handleDeleteDashboard = async () => {
    if (!activeDashboard) return;

    if (store.dashboards.length <= 1) {
      Swal.fire({
        icon: 'info',
        title: 'No se puede eliminar',
        text: 'Debe existir al menos un reporte personalizado.',
        confirmButtonColor: '#1976d2'
      });
      return;
    }

    const user = getCurrentUser();
    if (!user?.id_usuario) {
      setSnack('No se pudo identificar al usuario para eliminar el reporte.');
      return;
    }

    const result = await Swal.fire({
      icon: 'warning',
      title: '¿Eliminar reporte?',
      text: `Se eliminará "${activeDashboard.nombre}" con todos sus widgets.`,
      showCancelButton: true,
      confirmButtonText: 'Sí, eliminar',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#d33',
      cancelButtonColor: '#6b7280'
    });

    if (!result.isConfirmed) return;

    const { error: deleteError } = await supabase
      .from('reportes_personalizados')
      .delete()
      .eq('id', activeDashboard.id)
      .eq('id_usuario', user.id_usuario);

    if (deleteError) {
      console.error('No se pudo eliminar el reporte personalizado:', deleteError);
      setSnack('No se pudo eliminar el reporte personalizado.');
      return;
    }

    setStore((prev) => {
      const dashboards = prev.dashboards.filter((dashboard) => dashboard.id !== prev.activeId);
      return { dashboards, activeId: dashboards[0]?.id || '' };
    });
    setSnack('Reporte eliminado');
  };

  const openAddWidget = () => {
    const source = SOURCE_MAP.top_clientes_inversion;
    setWidgetForm({
      sourceKey: source.key,
      title: source.label,
      viz: source.defaultViz,
      size: source.defaultSize,
      limit: source.defaultLimit
    });
    setWidgetDialog({ mode: 'add' });
  };

  const openEditWidget = (widget) => {
    setWidgetForm({
      sourceKey: widget.sourceKey,
      title: widget.title,
      viz: widget.viz,
      size: widget.size,
      limit: widget.limit
    });
    setWidgetDialog({ mode: 'edit', id: widget.id });
  };

  const handleSourceChange = (key) => {
    const source = SOURCE_MAP[key];
    if (!source) return;
    setWidgetForm((prev) => ({
      ...prev,
      sourceKey: key,
      title: source.label,
      viz: source.kind === 'kpi' ? 'kpi' : source.defaultViz,
      size: source.defaultSize || (source.kind === 'kpi' ? 'sm' : 'md'),
      limit: source.defaultLimit || 10
    }));
  };

  const handleSaveWidget = () => {
    const source = SOURCE_MAP[widgetForm.sourceKey];
    if (!source) return;

    const vizOptions = allowedViz(source);
    const widgetData = {
      sourceKey: source.key,
      title: String(widgetForm.title || '').trim() || source.label,
      viz: vizOptions.includes(widgetForm.viz) ? widgetForm.viz : vizOptions[0],
      size: ['sm', 'md', 'lg'].includes(widgetForm.size) ? widgetForm.size : 'md',
      limit: Math.min(25, Math.max(10, Number(widgetForm.limit) || 10))
    };

    if (widgetDialog?.mode === 'edit') {
      updateWidgets((current) => current.map((widget) => (
        widget.id === widgetDialog.id ? { ...widget, ...widgetData } : widget
      )));
      setSnack('Widget actualizado');
    } else {
      updateWidgets((current) => [...current, { id: makeId(), ...widgetData }]);
      setSnack('Widget agregado');
    }

    setWidgetDialog(null);
  };

  const handleDeleteWidget = async (widget) => {
    const result = await Swal.fire({
      icon: 'warning',
      title: '¿Eliminar widget?',
      text: `Se quitará "${widget.title}" del reporte.`,
      showCancelButton: true,
      confirmButtonText: 'Sí, quitar',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#d33',
      cancelButtonColor: '#6b7280'
    });

    if (!result.isConfirmed) return;
    updateWidgets((current) => current.filter((item) => item.id !== widget.id));
    setSnack('Widget eliminado');
  };

  const handleDuplicateWidget = (widget) => {
    updateWidgets((current) => {
      const index = current.findIndex((item) => item.id === widget.id);
      const copy = { ...widget, id: makeId() };
      const next = [...current];
      next.splice(index + 1, 0, copy);
      return next;
    });
    setSnack('Widget duplicado');
  };

  const handleResizeWidget = (widgetId) => {
    updateWidgets((current) => current.map((widget) => (
      widget.id === widgetId ? { ...widget, size: sizeCycle[widget.size] || 'md' } : widget
    )));
  };

  const handleMoveWidget = (widgetId, direction) => {
    updateWidgets((current) => {
      const index = current.findIndex((widget) => widget.id === widgetId);
      const target = index + direction;
      if (index < 0 || target < 0 || target >= current.length) return current;
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const handleDragStart = (widgetId) => setDragId(widgetId);
  const handleDragEnter = (widgetId) => setOverId(widgetId);
  const handleDragEnd = () => {
    setDragId(null);
    setOverId(null);
  };

  const handleDrop = (targetId) => {
    if (dragId && dragId !== targetId) {
      updateWidgets((current) => {
        const from = current.findIndex((widget) => widget.id === dragId);
        const to = current.findIndex((widget) => widget.id === targetId);
        if (from < 0 || to < 0) return current;
        const next = [...current];
        const [moved] = next.splice(from, 1);
        next.splice(to, 0, moved);
        return next;
      });
    }
    setDragId(null);
    setOverId(null);
  };

  const handleExport = () => {
    if (!filteredDataset) {
      Swal.fire({
        icon: 'info',
        title: 'Sin datos para exportar',
        text: 'Selecciona al menos un filtro y espera a que el reporte cargue sus datos.',
        confirmButtonColor: '#1976d2'
      });
      return;
    }

    try {
      const workbook = XLSX.utils.book_new();
      const generatedAt = new Date();
      const summaryRows = [
        ['REPORTE PERSONALIZADO'],
        ['Nombre', activeDashboard?.nombre || 'Reporte'],
        ['Generado', generatedAt.toLocaleString('es-CL')],
        ['Widgets', widgets.length],
        [],
        ['FILTROS APLICADOS']
      ];

      if (filterSummaryParts.length) {
        filterSummaryParts.forEach((part) => summaryRows.push([part]));
      } else {
        summaryRows.push(['Sin filtros']);
      }

      summaryRows.push(
        [],
        ['RESULTADO'],
        ['Líneas de alternativa', filteredDataset.alternativas.length],
        ['Órdenes vigentes', filteredDataset.activeOrders.length],
        ['Órdenes registradas', filteredDataset.ordenes.length],
        [],
        ['INDICADORES'],
        ['Indicador', 'Valor', 'Detalle']
      );

      const widgetSheets = [];

      widgets.forEach((widget) => {
        const payload = evaluateWidget(widget, filteredDataset);

        if (payload.kind === 'kpi') {
          summaryRows.push([widget.title, payload.formatted, payload.hint]);
          widgetSheets.push({
            title: widget.title,
            rows: [
              ['Indicador', 'Valor', 'Detalle'],
              [widget.title, payload.formatted, payload.hint]
            ]
          });
          return;
        }

        const total = Number(payload.total) || 0;
        const rows = [['#', 'Nombre', 'Valor', 'Porcentaje']];

        payload.rows.forEach((row, index) => {
          const value = Number(row.value) || 0;
          rows.push([
            index + 1,
            row.label,
            value,
            total > 0 ? Number(((value / total) * 100).toFixed(2)) : 0
          ]);
        });

        if (payload.hiddenCount > 0) {
          rows.push(
            [],
            ['Nota', `Mostrando ${payload.rows.length} de ${payload.rows.length + payload.hiddenCount} categorías`]
          );
        }

        widgetSheets.push({ title: widget.title, rows });
      });

      const summarySheet = XLSX.utils.aoa_to_sheet(summaryRows);
      summarySheet['!cols'] = [{ wch: 36 }, { wch: 26 }, { wch: 70 }];
      XLSX.utils.book_append_sheet(workbook, summarySheet, 'Resumen');

      if (filteredDataset.alternativas.length) {
        const altRows = [[
          'ID', 'Orden', 'Cliente', 'Agencia', 'Producto', 'Campaña',
          'Proveedor', 'Medio', 'Soporte', 'Año', 'Mes', 'Período', 'Monto'
        ]];

        filteredDataset.alternativas.forEach((alt) => {
          altRows.push([
            alt.id,
            alt.orderId,
            alt.clienteNombre,
            alt.agenciaNombre,
            alt.productoNombre,
            alt.campanaNombre,
            alt.proveedorNombre,
            alt.medioNombre,
            alt.soporteNombre,
            alt.anioYears || '',
            alt.mesNombre || '',
            alt.periodoLabel || '',
            Number(alt.monto) || 0
          ]);
        });

        const altSheet = XLSX.utils.aoa_to_sheet(altRows);
        altSheet['!cols'] = [
          { wch: 10 }, { wch: 12 }, { wch: 30 }, { wch: 24 }, { wch: 24 }, { wch: 28 },
          { wch: 24 }, { wch: 18 }, { wch: 26 }, { wch: 8 }, { wch: 12 }, { wch: 18 }, { wch: 16 }
        ];
        XLSX.utils.book_append_sheet(workbook, altSheet, 'Alternativas');
      }

      if (filteredDataset.ordenes.length) {
        const orderRows = [[
          'N° orden', 'Fecha creación', 'Estado', 'Cliente', 'Campaña',
          'Agencia', 'Producto', 'Proveedor', 'Soporte', 'ID'
        ]];

        filteredDataset.ordenes.forEach((order) => {
          orderRows.push([
            order.numero_correlativo ?? '',
            order.fechaCreacion || order.created_at || '',
            order.estado || 'Sin estado',
            order.clienteNombre,
            order.campanaNombre,
            order.agenciaNombre,
            order.productoNombre,
            order.proveedorNombre,
            order.soporteNombre,
            order.id_ordenes_de_comprar
          ]);
        });

        const orderSheet = XLSX.utils.aoa_to_sheet(orderRows);
        orderSheet['!cols'] = [
          { wch: 12 }, { wch: 16 }, { wch: 20 }, { wch: 30 }, { wch: 28 },
          { wch: 24 }, { wch: 24 }, { wch: 24 }, { wch: 26 }, { wch: 10 }
        ];
        XLSX.utils.book_append_sheet(workbook, orderSheet, 'Órdenes');
      }

      const usedSheetNames = new Set(['resumen', 'alternativas', 'órdenes']);
      const uniqueSheetName = (title) => {
        const base = String(title || 'Widget')
          .replace(/[\\/?*[\]:]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 31) || 'Widget';

        let name = base;
        let suffix = 2;

        while (usedSheetNames.has(name.toLowerCase())) {
          const tail = ` (${suffix})`;
          name = `${base.slice(0, 31 - tail.length)}${tail}`;
          suffix += 1;
        }

        usedSheetNames.add(name.toLowerCase());
        return name;
      };

      widgetSheets.forEach(({ title, rows }) => {
        const sheet = XLSX.utils.aoa_to_sheet(rows);
        sheet['!cols'] = [{ wch: 36 }, { wch: 40 }, { wch: 18 }, { wch: 14 }];
        XLSX.utils.book_append_sheet(workbook, sheet, uniqueSheetName(title));
      });

      const stamp = `${generatedAt.getFullYear()}${String(generatedAt.getMonth() + 1).padStart(2, '0')}${String(generatedAt.getDate()).padStart(2, '0')}-${String(generatedAt.getHours()).padStart(2, '0')}${String(generatedAt.getMinutes()).padStart(2, '0')}`;
      const safeName = (activeDashboard?.nombre || 'reporte')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^\w-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .toLowerCase() || 'reporte';

      XLSX.writeFile(workbook, `reporte-personalizado-${safeName}-${stamp}.xlsx`);
      setSnack('Excel exportado');
    } catch (err) {
      console.error('No se pudo generar el Excel:', err);
      Swal.fire({
        icon: 'error',
        title: 'Error al exportar',
        text: err?.message || 'No se pudo generar el archivo Excel.',
        confirmButtonColor: '#1976d2'
      });
    }
  };

  const updateFilters = (partial) => {
    updateActiveDashboard((dashboard) => ({
      ...dashboard,
      filters: normalizeFilters({
        ...(dashboard.filters || emptyFilters()),
        ...partial
      })
    }));
  };

  const handleClientesFilterChange = (selected) => {
    const values = resolveFilterSelection(selected, activeFilters?.clientes);
    updateFilters({
      clientes: values,
      agencias: [],
      productos: [],
      campanas: [],
      proveedores: [],
      medios: [],
      soportes: [],
      contratos: []
    });
  };

  const handleAgenciasFilterChange = (selected) => {
    const values = resolveFilterSelection(selected, activeFilters?.agencias);
    updateFilters({
      agencias: values,
      campanas: [],
      proveedores: [],
      medios: [],
      soportes: [],
      contratos: []
    });
  };

  const handleAnioFilterChange = (selected) => {
    const values = resolveFilterSelection(selected, activeFilters?.anio);
    updateFilters({
      anio: values,
      campanas: [],
      proveedores: [],
      medios: [],
      soportes: [],
      contratos: []
    });
  };

  const handleProductosFilterChange = (selected) => {
    const values = resolveFilterSelection(selected, activeFilters?.productos);
    updateFilters({
      productos: values,
      campanas: [],
      proveedores: [],
      medios: [],
      soportes: [],
      contratos: []
    });
  };

  const handleCampanasFilterChange = (selected) => {
    const values = resolveFilterSelection(selected, activeFilters?.campanas);
    updateFilters({
      campanas: values,
      proveedores: [],
      medios: [],
      soportes: [],
      contratos: []
    });
  };

  const handleEstadosFilterChange = (selected) => {
    const values = resolveFilterSelection(selected, activeFilters?.estadosCampana);
    updateFilters({
      estadosCampana: values,
      campanas: [],
      proveedores: [],
      medios: [],
      soportes: [],
      contratos: []
    });
  };

  const handleSimpleFilterChange = (field, selected) => {
    const values = resolveFilterSelection(selected, activeFilters?.[field]);
    updateFilters({ [field]: values });
  };

  const handleMesesFilterChange = (selected) => handleSimpleFilterChange('meses', selected);
  const handleProveedoresFilterChange = (selected) => {
    const values = resolveFilterSelection(selected, activeFilters?.proveedores);
    updateFilters({
      proveedores: values,
      soportes: [],
      contratos: []
    });
  };
  const handleMediosFilterChange = (selected) => {
    const values = resolveFilterSelection(selected, activeFilters?.medios);
    updateFilters({
      medios: values,
      soportes: []
    });
  };
  const handleSoportesFilterChange = (selected) => handleSimpleFilterChange('soportes', selected);
  const handleContratosFilterChange = (selected) => handleSimpleFilterChange('contratos', selected);

  const handleClearFilters = () => {
    updateActiveDashboard((dashboard) => ({ ...dashboard, filters: emptyFilters() }));
  };

  return (
    <div className="rp-page">
      <div className="rp-intro rp-no-print">
        <div>
          <Typography variant="h5">Reportes Personalizados</Typography>
          <Typography variant="body2" color="text.secondary">
            Construye tu propio dashboard: agrega indicadores, rankings y gráficos, arrástralos y guárdalos por usuario.
          </Typography>
        </div>
        <ButtonGroup variant="outlined" size="small">
          <Button startIcon={<RefreshIcon />} onClick={refreshData} disabled={loading}>
            Actualizar datos
          </Button>
          <Button
            startIcon={<DownloadIcon />}
            onClick={handleExport}
            disabled={!filteredDataset || loading}
          >
            Exportar Excel
          </Button>
        </ButtonGroup>
      </div>

      <Paper className="rp-toolbar rp-no-print" elevation={0}>
        <div className="rp-toolbar-row">
          <FormControl size="small" sx={{ minWidth: 230 }}>
            <InputLabel id="rp-dashboard-label">Reporte</InputLabel>
            <Select
              labelId="rp-dashboard-label"
              label="Reporte"
              value={activeDashboard?.id || ''}
              onChange={(event) => handleSelectDashboard(event.target.value)}
            >
              {store.dashboards.map((dashboard) => (
                <MenuItem key={dashboard.id} value={dashboard.id}>
                  {dashboard.nombre}
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          <Button size="small" startIcon={<AddIcon />} onClick={handleOpenNewDashboard}>
            Nuevo
          </Button>

          <div className="rp-toolbar-actions">
            <Tooltip title="Renombrar reporte">
              <IconButton size="small" onClick={handleOpenRenameDashboard}>
                <EditIcon fontSize="small" />
              </IconButton>
            </Tooltip>
            <Tooltip title="Duplicar reporte">
              <IconButton size="small" onClick={handleDuplicateDashboard}>
                <ContentCopyIcon fontSize="small" />
              </IconButton>
            </Tooltip>
            <span className="rp-toolbar-sep" />
            <Tooltip title="Eliminar reporte">
              <IconButton size="small" className="rp-icon-danger" onClick={handleDeleteDashboard}>
                <DeleteIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          </div>

          <Box sx={{ flex: 1 }} />

          <div className="rp-toolbar-actions">
            <Chip
              size="small"
              variant="outlined"
              icon={<DashboardCustomizeIcon />}
              label={`${widgets.length} widget${widgets.length === 1 ? '' : 's'}`}
            />
            <Chip
              size="small"
              clickable
              color={editing ? 'primary' : 'default'}
              variant={editing ? 'filled' : 'outlined'}
              icon={<TuneIcon />}
              label={editing ? 'Modo edición' : 'Vista'}
              onClick={() => setEditing((value) => !value)}
            />
            <span className="rp-toolbar-sep" />
            <Button
              size="small"
              variant="contained"
              startIcon={<AddIcon />}
              onClick={openAddWidget}
              disabled={!activeDashboard}
            >
              Agregar widget
            </Button>
          </div>
        </div>
        <div className="rp-toolbar-meta">
          <span>
            {loading
              ? 'Actualizando datos…'
              : lastUpdated
                ? `Datos actualizados: ${formatDateTime(lastUpdated)}`
                : 'Sin datos cargados'}
          </span>
          <Divider orientation="vertical" flexItem />
          <span>
            {editing
              ? 'Arrastra las tarjetas para ordenarlas. Usa los botones de cada widget para editar, duplicar, redimensionar o eliminar.'
              : 'Activa "Modo edición" para reorganizar y ajustar tus widgets.'}
          </span>
          <span style={{ marginLeft: 'auto' }}>Guardado automático por usuario en Supabase</span>
        </div>
      </Paper>

      <Paper className="rp-filters rp-no-print" elevation={0}>
        <div className="rp-filters-head">
          <div className="rp-filters-title">
            <FilterAltIcon fontSize="small" sx={{ color: '#4F46E5' }} />
            <Typography variant="subtitle2">Filtros del reporte</Typography>
            <Chip
              size="small"
              color={filterCount > 0 ? 'primary' : 'default'}
              variant={filterCount > 0 ? 'filled' : 'outlined'}
              label={filterCount > 0 ? `${filterCount} filtro${filterCount === 1 ? '' : 's'}` : 'Sin filtros'}
            />
          </div>
          <Button
            size="small"
            startIcon={<ClearIcon />}
            onClick={handleClearFilters}
            disabled={filterCount === 0}
          >
            Limpiar filtros
          </Button>
        </div>

        <div className="rp-filter-row">
          <Autocomplete
            multiple
            size="small"
            options={withAllOption(filterOptions.clientes, 'Todos')}
            value={selectedClientes}
            onChange={(event, options) => handleClientesFilterChange(options)}
            getOptionLabel={(option) => option.label}
            getOptionKey={(option) => option.id}
            isOptionEqualToValue={(option, value) => option.id === value.id}
            renderInput={(params) => <TextField {...params} label="Clientes" placeholder="Seleccionar" />}
            onOpen={() => ensureOptions('clientes')}
            loading={Boolean(optionsLoading.clientes)}
            loadingText="Cargando clientes…"
            disableCloseOnSelect
            limitTags={1}
            noOptionsText="Sin clientes"
            sx={{ minWidth: 280, flex: '1 1 300px', maxWidth: 460 }}
          />

          <Autocomplete
            multiple
            size="small"
            options={withAllOption(filterOptions.agencias, 'Todas')}
            value={selectedAgencias}
            onChange={(event, options) => handleAgenciasFilterChange(options)}
            getOptionLabel={(option) => option.label}
            getOptionKey={(option) => option.id}
            isOptionEqualToValue={(option, value) => option.id === value.id}
            renderInput={(params) => <TextField {...params} label="Agencias" placeholder="Seleccionar" />}
            onOpen={() => ensureOptions('agencias')}
            loading={Boolean(optionsLoading.agencias)}
            loadingText="Cargando agencias…"
            disableCloseOnSelect
            limitTags={1}
            noOptionsText="Sin agencias"
            sx={{ minWidth: 240, flex: '1 1 240px', maxWidth: 360 }}
          />

          <Autocomplete
            multiple
            size="small"
            options={withAllOption(filterOptions.anios, 'Todos')}
            value={selectedAnios}
            onChange={(event, options) => handleAnioFilterChange(options)}
            getOptionLabel={(option) => option.label}
            getOptionKey={(option) => option.id}
            isOptionEqualToValue={(option, value) => option.id === value.id}
            renderInput={(params) => <TextField {...params} label="Años" placeholder="Seleccionar" />}
            onOpen={() => ensureOptions('anios')}
            loading={Boolean(optionsLoading.anios)}
            loadingText="Cargando años…"
            disableCloseOnSelect
            limitTags={1}
            noOptionsText="Sin años"
            sx={{ minWidth: 200, flex: '1 1 200px', maxWidth: 300 }}
          />

          <Autocomplete
            multiple
            size="small"
            options={withAllOption(filterOptions.meses, 'Todos')}
            value={selectedMeses}
            onChange={(event, options) => handleMesesFilterChange(options)}
            getOptionLabel={(option) => option.label}
            getOptionKey={(option) => option.id}
            isOptionEqualToValue={(option, value) => option.id === value.id}
            renderInput={(params) => <TextField {...params} label="Meses" placeholder="Seleccionar" />}
            onOpen={() => ensureOptions('meses')}
            loading={Boolean(optionsLoading.meses)}
            loadingText="Cargando meses…"
            disableCloseOnSelect
            limitTags={1}
            noOptionsText="Sin meses"
            sx={{ minWidth: 240, flex: '1 1 240px', maxWidth: 360 }}
          />

          <Autocomplete
            multiple
            size="small"
            options={withAllOption(filterOptions.campanas, 'Todas')}
            value={selectedCampanas}
            onChange={(event, options) => handleCampanasFilterChange(options)}
            getOptionLabel={(option) => option.label}
            getOptionKey={(option) => option.id}
            isOptionEqualToValue={(option, value) => option.id === value.id}
            renderInput={(params) => <TextField {...params} label="Campañas" placeholder="Seleccionar" />}
            onOpen={() => ensureOptions('campanas')}
            loading={Boolean(optionsLoading.campanas)}
            loadingText="Cargando campañas…"
            disableCloseOnSelect
            limitTags={1}
            noOptionsText="Sin campañas para los filtros actuales"
            sx={{ minWidth: 260, flex: '1 1 280px', maxWidth: 420 }}
          />
        </div>

        <div className="rp-filter-row rp-filter-row--secondary">
          <Autocomplete
            multiple
            size="small"
            options={withAllOption(filterOptions.productos, 'Todos')}
            value={selectedProductos}
            onChange={(event, options) => handleProductosFilterChange(options)}
            getOptionLabel={(option) => option.label}
            getOptionKey={(option) => option.id}
            isOptionEqualToValue={(option, value) => option.id === value.id}
            renderInput={(params) => <TextField {...params} label="Productos" placeholder="Seleccionar" />}
            onOpen={() => ensureOptions('productos')}
            loading={Boolean(optionsLoading.productos)}
            loadingText="Cargando productos…"
            disableCloseOnSelect
            limitTags={1}
            noOptionsText="Sin productos"
            sx={{ minWidth: 220, flex: '1 1 220px', maxWidth: 330 }}
          />

          <Autocomplete
            multiple
            size="small"
            options={withAllOption(filterOptions.proveedores, 'Todos')}
            value={selectedProveedores}
            onChange={(event, options) => handleProveedoresFilterChange(options)}
            getOptionLabel={(option) => option.label}
            getOptionKey={(option) => option.id}
            isOptionEqualToValue={(option, value) => option.id === value.id}
            renderInput={(params) => <TextField {...params} label="Proveedores" placeholder="Seleccionar" />}
            onOpen={() => ensureOptions('proveedores')}
            loading={Boolean(optionsLoading.proveedores)}
            loadingText="Cargando proveedores…"
            disableCloseOnSelect
            limitTags={1}
            noOptionsText="Sin proveedores"
            sx={{ minWidth: 240, flex: '1 1 240px', maxWidth: 350 }}
          />

          <Autocomplete
            multiple
            size="small"
            options={withAllOption(filterOptions.medios, 'Todos')}
            value={selectedMedios}
            onChange={(event, options) => handleMediosFilterChange(options)}
            getOptionLabel={(option) => option.label}
            getOptionKey={(option) => option.id}
            isOptionEqualToValue={(option, value) => option.id === value.id}
            renderInput={(params) => <TextField {...params} label="Medios" placeholder="Seleccionar" />}
            onOpen={() => ensureOptions('medios')}
            loading={Boolean(optionsLoading.medios)}
            loadingText="Cargando medios…"
            disableCloseOnSelect
            limitTags={1}
            noOptionsText="Sin medios"
            sx={{ minWidth: 220, flex: '1 1 220px', maxWidth: 310 }}
          />

          <Autocomplete
            multiple
            size="small"
            options={withAllOption(filterOptions.soportes, 'Todos')}
            value={selectedSoportes}
            onChange={(event, options) => handleSoportesFilterChange(options)}
            getOptionLabel={(option) => option.label}
            getOptionKey={(option) => option.id}
            isOptionEqualToValue={(option, value) => option.id === value.id}
            renderInput={(params) => <TextField {...params} label="Soportes" placeholder="Seleccionar" />}
            onOpen={() => ensureOptions('soportes')}
            loading={Boolean(optionsLoading.soportes)}
            loadingText="Cargando soportes…"
            disableCloseOnSelect
            limitTags={1}
            noOptionsText="Sin soportes"
            sx={{ minWidth: 260, flex: '1 1 260px', maxWidth: 380 }}
          />

          <Autocomplete
            multiple
            size="small"
            options={withAllOption(filterOptions.contratos, 'Todos')}
            value={selectedContratos}
            onChange={(event, options) => handleContratosFilterChange(options)}
            getOptionLabel={(option) => option.label}
            getOptionKey={(option) => option.id}
            isOptionEqualToValue={(option, value) => option.id === value.id}
            renderInput={(params) => <TextField {...params} label="Contratos" placeholder="Seleccionar" />}
            onOpen={() => ensureOptions('contratos')}
            loading={Boolean(optionsLoading.contratos)}
            loadingText="Cargando contratos…"
            disableCloseOnSelect
            limitTags={1}
            noOptionsText="Sin contratos"
            sx={{ minWidth: 260, flex: '1 1 260px', maxWidth: 380 }}
          />

          <Autocomplete
            multiple
            size="small"
            options={withAllOption(CAMPANA_ESTADO_OPTIONS, 'Todos')}
            value={selectedEstados}
            onChange={(event, options) => handleEstadosFilterChange(options)}
            getOptionLabel={(option) => option.label}
            getOptionKey={(option) => option.id}
            isOptionEqualToValue={(option, value) => option.id === value.id}
            renderInput={(params) => <TextField {...params} label="Estado campaña" placeholder="Seleccionar" />}
            disableCloseOnSelect
            limitTags={2}
            noOptionsText="Sin estados"
            sx={{ minWidth: 200, flex: '0 0 200px' }}
          />
        </div>

        <div className="rp-filter-summary">
          <span>{filterSummary}</span>
          {filteredDataset && (
            <span>
              {' · '}
              {pluralize(filteredDataset.alternativas.length, 'línea de alternativa', 'líneas de alternativa')}
              {' · '}
              {pluralize(filteredDataset.activeOrders.length, 'orden vigente', 'órdenes vigentes')}
            </span>
          )}
        </div>
      </Paper>

      {filterCount > 0 && filteredDataset
        && filteredDataset.alternativas.length === 0
        && filteredDataset.campanas.length === 0 && (
        <Alert severity="info" sx={{ mb: 2 }}>
          No hay datos para los filtros seleccionados. Prueba con otro mes, cliente, campaña o año.
        </Alert>
      )}

      {error && (
        <Alert
          severity="warning"
          sx={{ mb: 2 }}
          action={(
            <Button color="inherit" size="small" onClick={refreshData}>
              Reintentar
            </Button>
          )}
        >
          {error} Los widgets se mostrarán sin datos hasta que la conexión se restablezca.
        </Alert>
      )}

      {loadingReports ? (
        <div className="rp-loading">
          <CircularProgress size={28} />
          <div>
            <Typography variant="subtitle1">Cargando tus reportes personalizados…</Typography>
            <Typography variant="body2" color="text.secondary">
              Obteniendo la configuración guardada para tu usuario en Supabase.
            </Typography>
          </div>
        </div>
      ) : filterCount === 0 && !dataset ? (
        <div className="rp-empty">
          <FilterAltIcon sx={{ fontSize: 48, color: '#9ca3af' }} />
          <Typography variant="h6" sx={{ mt: 1 }}>Selecciona filtros para generar tu reporte</Typography>
          <Typography variant="body2">
            No se consultará Supabase hasta que elijas al menos un filtro. Selecciona un cliente,
            un año, un mes o cualquier otra dimensión para cargar solo los datos necesarios.
          </Typography>
        </div>
      ) : loading && !dataset ? (
        <div className="rp-loading">
          <CircularProgress size={28} />
          <div>
            <Typography variant="subtitle1">Consultando información con los filtros seleccionados…</Typography>
            <Typography variant="body2" color="text.secondary">
              Solo se solicitan las campañas, órdenes y alternativas que coinciden con tu selección.
            </Typography>
          </div>
        </div>
      ) : dataset ? (
        widgets.length === 0 ? (
          <div className="rp-empty">
            <DashboardCustomizeIcon sx={{ fontSize: 48, color: '#9ca3af' }} />
            <Typography variant="h6" sx={{ mt: 1 }}>Tu reporte está vacío</Typography>
            <Typography variant="body2">
              Agrega tu primer widget: puedes mostrar quién gastó más, quién tiene más campañas activas,
              inversión por mes, órdenes por estado y muchos indicadores más.
            </Typography>
            <Button
              variant="contained"
              startIcon={<AddIcon />}
              onClick={openAddWidget}
              sx={{ mt: 2 }}
            >
              Agregar mi primer widget
            </Button>
          </div>
        ) : (
          <div className="rp-grid">
            {widgets.map((widget) => (
              <WidgetCard
                key={widget.id}
                widget={widget}
                dataset={filteredDataset}
                editing={editing}
                isDragging={dragId === widget.id}
                isOver={overId === widget.id && dragId !== widget.id}
                onEdit={openEditWidget}
                onDelete={handleDeleteWidget}
                onDuplicate={handleDuplicateWidget}
                onResize={handleResizeWidget}
                onMove={handleMoveWidget}
                onDragStart={handleDragStart}
                onDragEnter={handleDragEnter}
                onDrop={handleDrop}
                onDragEnd={handleDragEnd}
              />
            ))}
          </div>
        )
      ) : activeDashboard ? (
        <div className="rp-empty">
          <Typography variant="h6">No se pudieron cargar los datos</Typography>
          <Typography variant="body2">
            Revisa los filtros seleccionados o vuelve a intentarlo con “Actualizar datos”.
          </Typography>
          <Button variant="outlined" startIcon={<RefreshIcon />} onClick={refreshData} sx={{ mt: 2 }}>
            Reintentar consulta
          </Button>
        </div>
      ) : (
        <div className="rp-empty">
          <Typography variant="h6">No hay reportes disponibles</Typography>
          <Button variant="contained" startIcon={<AddIcon />} onClick={handleOpenNewDashboard} sx={{ mt: 2 }}>
            Crear reporte
          </Button>
        </div>
      )}

      <Dialog open={Boolean(widgetDialog)} onClose={() => setWidgetDialog(null)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          {widgetDialog?.mode === 'edit' ? 'Editar widget' : 'Nuevo widget'}
          <IconButton size="small" onClick={() => setWidgetDialog(null)}>
            <CloseIcon fontSize="small" />
          </IconButton>
        </DialogTitle>
        <DialogContent dividers>
          <FormControl fullWidth size="small" sx={{ mt: 1 }}>
            <InputLabel id="rp-source-label">Indicador o métrica</InputLabel>
            <Select
              labelId="rp-source-label"
              label="Indicador o métrica"
              value={widgetForm.sourceKey}
              onChange={(event) => handleSourceChange(event.target.value)}
              MenuProps={{ PaperProps: { style: { maxHeight: 380 } } }}
            >
              {SOURCE_CATEGORIES.map((category) => {
                const items = SOURCES.filter((source) => source.category === category);
                if (!items.length) return null;
                return [
                  <ListSubheader key={`cat-${category}`}>{category}</ListSubheader>,
                  ...items.map((source) => (
                    <MenuItem key={source.key} value={source.key}>
                      {source.label}
                    </MenuItem>
                  ))
                ];
              })}
            </Select>
          </FormControl>
          <Typography variant="caption" color="text.secondary" display="block" className="rp-source-hint">
            {SOURCE_MAP[widgetForm.sourceKey]?.description}
          </Typography>

          <TextField
            fullWidth
            size="small"
            label="Título del widget"
            value={widgetForm.title}
            placeholder={SOURCE_MAP[widgetForm.sourceKey]?.label}
            onChange={(event) => setWidgetForm((prev) => ({ ...prev, title: event.target.value }))}
            sx={{ mt: 2 }}
          />

          <Box display="flex" gap={2} mt={2} flexWrap="wrap">
            <FormControl size="small" sx={{ minWidth: 180, flex: 1 }}>
              <InputLabel id="rp-size-label">Tamaño</InputLabel>
              <Select
                labelId="rp-size-label"
                label="Tamaño"
                value={widgetForm.size}
                onChange={(event) => setWidgetForm((prev) => ({ ...prev, size: event.target.value }))}
              >
                <MenuItem value="sm">Pequeño (1/4)</MenuItem>
                <MenuItem value="md">Mediano (1/2)</MenuItem>
                <MenuItem value="lg">Grande (ancho completo)</MenuItem>
              </Select>
            </FormControl>

            {SOURCE_MAP[widgetForm.sourceKey]?.kind === 'series' && (
              <FormControl size="small" sx={{ minWidth: 170, flex: 1 }}>
                <InputLabel id="rp-limit-label">Categorías</InputLabel>
                <Select
                  labelId="rp-limit-label"
                  label="Categorías"
                  value={widgetForm.limit}
                  onChange={(event) => setWidgetForm((prev) => ({ ...prev, limit: event.target.value }))}
                >
                  {[10, 15, 20, 25].map((value) => (
                    <MenuItem key={value} value={value}>{value} categorías</MenuItem>
                  ))}
                </Select>
              </FormControl>
            )}
          </Box>

          {SOURCE_MAP[widgetForm.sourceKey]?.kind === 'series' ? (
            <Box mt={2}>
              <Typography variant="subtitle2" gutterBottom>Visualización</Typography>
              <ToggleButtonGroup
                exclusive
                size="small"
                value={widgetForm.viz}
                onChange={(event, value) => {
                  if (value) setWidgetForm((prev) => ({ ...prev, viz: value }));
                }}
              >
                <ToggleButton value="bar">
                  <BarChartIcon fontSize="small" sx={{ mr: 1 }} />
                  Barras
                </ToggleButton>
                <ToggleButton value="pie">
                  <PieChartIcon fontSize="small" sx={{ mr: 1 }} />
                  Torta
                </ToggleButton>
                <ToggleButton value="table">
                  <TableChartIcon fontSize="small" sx={{ mr: 1 }} />
                  Tabla
                </ToggleButton>
              </ToggleButtonGroup>
            </Box>
          ) : (
            <Alert severity="info" sx={{ mt: 2 }}>
              Este indicador se muestra como tarjeta KPI con su valor y contexto.
            </Alert>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setWidgetDialog(null)}>Cancelar</Button>
          <Button variant="contained" onClick={handleSaveWidget}>
            {widgetDialog?.mode === 'edit' ? 'Guardar cambios' : 'Agregar widget'}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={Boolean(nameDialog)} onClose={() => setNameDialog(null)} maxWidth="xs" fullWidth>
        <DialogTitle>
          {nameDialog?.mode === 'new' ? 'Nuevo reporte' : 'Renombrar reporte'}
        </DialogTitle>
        <DialogContent sx={{ pt: 1.5 }}>
          <Typography variant="body2" sx={{ fontWeight: 600, mb: 1, color: 'text.primary' }}>
            Nombre del reporte
          </Typography>
          <TextField
            autoFocus
            fullWidth
            placeholder="Ingresa el nombre del reporte"
            value={nameDialog?.nombre || ''}
            inputProps={{ 'aria-label': 'Nombre del reporte' }}
            onChange={(event) => setNameDialog((prev) => ({ ...prev, nombre: event.target.value }))}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                handleSubmitDashboardName();
              }
            }}
          />
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1.5 }}>
            Cada reporte guarda sus propios widgets y se almacena automáticamente para tu usuario en la base de datos.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setNameDialog(null)}>Cancelar</Button>
          <Button variant="contained" onClick={handleSubmitDashboardName}>
            {nameDialog?.mode === 'new' ? 'Crear reporte' : 'Guardar nombre'}
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar
        open={Boolean(snack)}
        autoHideDuration={2400}
        onClose={() => setSnack('')}
        message={snack}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      />



    </div>
  );
};

export default ReportePersonalizado;




