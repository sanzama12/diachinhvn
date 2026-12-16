/**
 * Strict Domain Types for DiaChinhVN Pro (Zero `any` Policy).
 */

export type UserRole = "USER" | "ADMIN" | "DATA_STEWARD";
export type AccountStatus = "PENDING_APPROVAL" | "APPROVED" | "SUSPENDED";
export type DataSyncStatus = "OFFICIAL_SYNCED" | "PARTIAL_SYNCED" | "UNSYNCED";
export type LegalReadinessLevel = "GREEN" | "AMBER" | "RED";
export type WorkspaceTab = "map" | "digitizer" | "market" | "legal" | "admin";
export type BasemapMode = "satellite" | "hybrid" | "clarity" | "roadmap";

export interface FeatureFlags {
  perm_state_price: boolean;
  perm_planning_map: boolean;
  perm_heat_index: boolean;
  perm_parcel_vn2000: boolean;
  perm_legal_prescreen: boolean;
}

export type FeatureFlagKey = keyof FeatureFlags;

export interface UserProfile {
  user_id: string;
  email: string | null;
  phone: string | null;
  full_name: string;
  organization: string | null;
  role: UserRole;
  status: AccountStatus;
  approved_by?: string | null;
  approved_at?: string | null;
  last_login_at?: string | null;
  created_at: string;
  feature_flags: FeatureFlags;
}

export interface LegacyMeridianOption {
  label: string;
  meridian_deg: number;
}

export interface ProvinceRecord {
  province_code: string;
  name_vi: string;
  short_name: string;
  admin_type: "Thành phố trực thuộc TW" | "Tỉnh";
  region: string;
  capital_name: string;
  merged_from: string[];
  is_merged: boolean;
  central_meridian_deg: number;
  zone_width_deg: 3 | 6;
  scale_factor: number;
  legacy_meridians: LegacyMeridianOption[];
  centroid_lat: number;
  centroid_lng: number;
  bbox: [number, number, number, number];
  official_portal_url: string;
  national_portal_url: string;
  planning_sync_status: DataSyncStatus;
  price_sync_status: DataSyncStatus;
  heat_sync_status: DataSyncStatus;
}

export interface LandUseCodeSpec {
  land_code: string;
  name_vi: string;
  land_group: string;
  color_number: number;
  rgb: [number, number, number];
  hex_color: string;
  is_buildable: boolean;
  is_convertible: boolean;
  is_public_acquisition: boolean;
  legal_explanation: string;
  reference_clause: string;
}

export interface SourceProvenance {
  source_agency: string;
  legal_document: string;
  effective_date: string;
  official_url: string;
}

export interface DataSourceRecord {
  source_id: string;
  province_code: string | null;
  source_name: string;
  source_type: "WMS" | "XYZ" | "MVT" | "GEOJSON" | "PDF_DECISION" | "PORTAL_WEB" | "SENTINEL_STAC";
  data_domain: "PLANNING_MAP" | "STATE_LAND_PRICE" | "CADASTRE_PARCEL" | "AUCTION_MARKET" | "SATELLITE_IMAGERY";
  source_agency: string;
  legal_document: string;
  effective_date: string | null;
  official_url: string;
  service_endpoint: string | null;
  wms_layers: string | null;
  is_active: boolean;
  is_verified_official: boolean;
  last_synced_at: string | null;
  notes: string | null;
}

export interface StateLandPriceRecord extends SourceProvenance {
  price_id: string;
  province_code: string;
  source_id: string;
  ward_or_area_name: string;
  street_name: string;
  segment_from: string;
  segment_to: string;
  land_code: string;
  land_name_vi: string;
  hex_color: string;
  vt1_vnd_sqm: number;
  vt2_vnd_sqm: number | null;
  vt3_vnd_sqm: number | null;
  vt4_vnd_sqm: number | null;
  verified_market_min_vnd_sqm: number | null;
  verified_market_max_vnd_sqm: number | null;
  previous_vt1_vnd_sqm: number | null;
  yoy_adjustment_pct: number | null;
}

export interface HeatIndexMetricRecord extends SourceProvenance {
  metric_id: string;
  province_code: string;
  source_id: string;
  area_label: string;
  period_month: string;
  h3_index: string;
  quadkey_l12: string;
  centroid_lat: number;
  centroid_lng: number;
  price_momentum_score: number;
  search_demand_score: number;
  infra_planning_score: number;
  auction_tx_score: number;
  composite_heat_score: number;
  heat_band_vi: string;
  heat_color_hex: string;
  hexagon_wgs84_ring: [number, number][];
}

export interface ZoningPolygonRecord extends SourceProvenance {
  zoning_id: string;
  province_code: string;
  source_id: string;
  land_code: string;
  land_name_vi: string;
  hex_color: string;
  legal_explanation: string;
  is_buildable: boolean;
  is_public_acquisition: boolean;
  zone_name: string;
  planning_period: string;
  plan_scale: string;
  area_sqm: number;
  wgs84_ring: [number, number][];
  bbox: [number, number, number, number];
}

export interface ParcelVertexVN2000 {
  index: number;
  x_northing: number;
  y_easting: number;
}

export interface EdgeMetric {
  edge_index: number;
  from_vertex: number;
  to_vertex: number;
  length_m: number;
  azimuth_deg: number;
  midpoint_wgs84: [number, number];
}

export interface ZoningOverlapItem extends SourceProvenance {
  zoning_id: string;
  land_code: string;
  land_name_vi: string;
  hex_color: string;
  zone_name: string;
  overlap_area_sqm: number;
  overlap_ratio_pct: number;
  is_public_acquisition: boolean;
  legal_explanation: string;
}

export interface AnalyzedParcelResult {
  parcel_id: string | null;
  province_code: string;
  province_name: string;
  central_meridian_deg: number;
  zone_width_deg: 3 | 6;
  map_sheet_no: number;
  parcel_no: number;
  land_code: string | null;
  vertices_vn2000: ParcelVertexVN2000[];
  geometry: {
    area_sqm: number;
    perimeter_m: number;
    vertex_count: number;
    centroid_vn2000: { x_northing: number; y_easting: number };
    centroid_wgs84: { lng: number; lat: number };
    edges: EdgeMetric[];
    wgs84_ring: [number, number][];
  };
  spatial_index: {
    h3_res10: string;
    quadkey_l18: string;
  };
  zoning_overlay: {
    parcel_area_sqm: number;
    has_official_zoning_coverage: boolean;
    overlaps: ZoningOverlapItem[];
    uncovered_area_sqm: number;
    uncovered_ratio_pct: number;
    has_acquisition_risk: boolean;
  };
  no_official_zoning_notice: {
    status: "NO_OFFICIAL_SOURCE";
    message: string;
    official_portal_url: string;
    national_portal_url: string;
  } | null;
  disclaimer: string;
}

export interface CustomOverlayLayer {
  id: string;
  name: string;
  type: "WMS" | "XYZ";
  tileUrl: string;
  sourceAgency: string;
  legalDocument: string;
  officialUrl: string;
  visible: boolean;
}

export type LegalProcedureType =
  | "FIRST_CERTIFICATE"
  | "CONVERT_TO_RESIDENTIAL"
  | "TRANSFER_BUY_SELL"
  | "SPLIT_PARCEL"
  | "CONSTRUCTION_PERMIT";

export interface LegalPrescreenCheck {
  criterion: string;
  status: "PASS" | "WARN" | "FAIL";
  detail: string;
  clause: string;
}

export interface LegalRiskAlert {
  severity: "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";
  code: string;
  title_vi: string;
  impact_vi: string;
  mitigation_vi: string;
  legal_basis: string;
}

export interface LegalCostItem {
  name_vi: string;
  formula_vi: string;
  amount_vnd: number | null;
  min_vnd: number | null;
  max_vnd: number | null;
  amount_range_vi: string;
  legal_basis: string;
  payer_vi: string;
  is_official_tax: boolean;
  note_vi?: string | null;
}

export interface LegalProvinceRefPrice {
  price_id: string;
  street_name: string;
  segment: string;
  land_code: string;
  vt1_vnd_sqm: number;
  vt2_vnd_sqm?: number | null;
  vt3_vnd_sqm?: number | null;
  vt4_vnd_sqm?: number | null;
  legal_document: string;
}

export interface LegalCostEstimation {
  currency: "VND";
  has_price_basis: boolean;
  price_basis_note_vi: string;
  area_sqm: number;
  state_residential_price_used: number | null;
  state_agri_price_used: number | null;
  contract_price_used: number | null;
  total_min_vnd: number | null;
  total_max_vnd: number | null;
  total_estimated_vnd: number | null;
  total_summary_vi: string;
  items: LegalCostItem[];
  province_reference_prices: LegalProvinceRefPrice[];
}

export interface LegalRoadmapStep {
  step_no: number;
  title_vi: string;
  agency_vi: string;
  duration_days_vi: string;
  detail_vi: string;
}

export interface LegalPrescreenInput {
  province_code: string;
  procedure_type?: LegalProcedureType;
  current_land_code?: string;
  zoning_land_code: string;
  public_zoning_overlap_pct: number;
  area_sqm?: number;
  residential_quota_sqm?: number;
  frontage_width_m?: number | null;
  split_count?: number;
  state_residential_price_vnd_sqm?: number | null;
  state_agri_price_vnd_sqm?: number | null;
  contract_price_vnd?: number | null;
  has_existing_certificate?: boolean;
  is_mortgaged?: boolean;
  is_co_owned?: boolean;
  has_public_road_access?: boolean;
  land_expiry_expired?: boolean;
  has_construction_violation?: boolean;
  has_dispute: boolean;
  has_acquisition_notice: boolean;
  document_status: string;
  stable_use_since_year: number;
  commune_confirmed_no_dispute: boolean;
  has_vn2000_survey_map: boolean;
  satellite_continuity_verified: boolean;
  location_label?: string | null;
}

export interface LegalPrefillContext {
  province_code: string;
  initial_mode?: "due_diligence" | "cost_calculator";
  procedure_type?: LegalProcedureType;
  zoning_land_code?: string;
  current_land_code?: string;
  area_sqm?: number;
  frontage_width_m?: number | null;
  state_residential_price_vnd_sqm?: number | null;
  contract_price_vnd?: number | null;
  public_zoning_overlap_pct?: number;
  has_vn2000_survey_map?: boolean;
  location_label?: string | null;
  lat?: number | null;
  lng?: number | null;
  map_sheet_no?: number | null;
  parcel_no?: number | null;
}

export interface DueDiligenceInput {
  province_code: string;
  location_query?: string;
  project_or_owner_name?: string | null;
  tax_code?: string | null;
  map_sheet_no?: number | null;
  parcel_no?: number | null;
  lat?: number | null;
  lng?: number | null;
  area_sqm?: number;
  residential_quota_sqm?: number;
  asking_price_vnd_sqm?: number | null;
  state_price_vnd_sqm?: number | null;
  has_red_book_tax_debt_note?: boolean;
  unpaid_tax_amount_vnd?: number | null;
  overdue_days?: number;
}

export interface DueDiligencePillar {
  id: string;
  name_vi: string;
  weight_pct: number;
  score: number;
  summary_vi: string;
}

export interface DueDiligenceAlert {
  severity: "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";
  pillar: string;
  code: string;
  title_vi: string;
  detail_vi: string;
  action_vi: string;
}

export interface DueDiligenceOsintArticle {
  title: string;
  url: string;
  source: string;
  is_trusted_source: boolean;
  pub_date: string;
  pub_year: number | null;
  category: string;
  severity: "CRITICAL" | "HIGH" | "MEDIUM";
  matched_keyword: string;
  rank_score: number;
}

export interface DueDiligenceResult {
  latency_ms: number;
  province_code: string;
  province_name: string;
  location_query: string;
  safety_score: number;
  risk_tier: "SAFE_LOW_RISK" | "MODERATE_CAUTION" | "HIGH_RISK_INVESTIGATE" | "CRITICAL_DO_NOT_DEPOSIT";
  risk_label_vi: string;
  has_critical_veto: boolean;
  copy_search_query: string;
  pillars: DueDiligencePillar[];
  alerts: DueDiligenceAlert[];
  tax_entity: {
    queried: boolean;
    status: string;
    tax_code?: string | null;
    is_active?: boolean | null;
    risk_level: string;
    message_vi: string;
    source_label?: string;
    official_verify_url?: string;
    entity?: {
      tax_code: string;
      name: string;
      international_name: string;
      short_name: string;
      address: string;
      tax_status: string;
    } | null;
  };
  tax_calculations: {
    annual_non_agri_land_tax_vnd: number | null;
    annual_non_agri_land_tax_vi: string;
    annual_tax_formula_vi: string;
    annual_tax_legal_basis: string;
    has_red_book_tax_debt_note: boolean;
    unpaid_tax_amount_vnd: number | null;
    overdue_days: number;
    late_payment_penalty_vnd: number | null;
    late_payment_penalty_vi: string | null;
    total_arrears_due_vnd: number | null;
    total_arrears_due_vi: string | null;
    late_penalty_formula_vi: string;
  };
  osint_disputes: {
    queried_target?: string;
    total_scanned_raw?: number;
    relevant_hit_count: number;
    critical_hit_count: number;
    high_hit_count: number;
    articles: DueDiligenceOsintArticle[];
    latency_ms?: number;
    source_label?: string;
  };
  market_signals: {
    sample_count: number;
    area_avg_vnd_sqm: number | null;
    area_median_vnd_sqm: number | null;
    area_p25_vnd_sqm: number | null;
    area_p75_vnd_sqm: number | null;
    red_flag_listing_count: number;
    red_flag_ratio_pct: number;
    flagged_samples: Array<{
      list_id: number;
      subject: string;
      price_vnd_sqm: number;
      severity: string;
      reason_vi: string;
      listing_url: string;
    }>;
    price_anomaly: {
      status: "PRICE_TRAP_EXTREME" | "BELOW_MARKET_VERIFY" | "OVERPRICED_BUBBLE" | "NORMAL_RANGE";
      asking_price_vnd_sqm: number;
      area_median_vnd_sqm: number;
      ratio_vs_median: number;
      diff_vs_median_pct: number;
      modified_z_iqr: number;
      verdict_vi: string;
    } | null;
  };
  planning_check: {
    alert_level: string;
    alert_headline_vi: string;
    is_official_public_data: boolean;
  } | null;
  official_registries: Array<{
    id: string;
    name_vi: string;
    purpose_vi: string;
    url: string;
    suggested_keyword: string;
  }>;
  disclaimer: string;
}

export interface LegalPrescreenResult {
  procedure_type: LegalProcedureType;
  procedure_label_vi: string;
  estimated_sla_vi: string;
  readiness_level: LegalReadinessLevel;
  readiness_label_vi: string;
  readiness_score: number;
  executive_summary_vi: string;
  risk_summary: {
    total_alerts: number;
    critical_count: number;
    high_count: number;
    medium_count: number;
  };
  risk_alerts: LegalRiskAlert[];
  cost_estimation: LegalCostEstimation;
  roadmap_steps: LegalRoadmapStep[];
  checks: LegalPrescreenCheck[];
  missing_documents: string[];
  statutory_citations: Array<{ article: string; document: string; summary: string }>;
  disclaimer: string;
}

export interface AuditLogEntry {
  log_id: number;
  actor_user_id: string | null;
  actor_name: string | null;
  action_type: string;
  target_entity: string;
  target_id: string;
  payload: Record<string, unknown>;
  created_at: string;
}

export interface AdminWardItem {
  code: number;
  name: string;
  division_type: string;
  codename: string;
}

export interface LegacyDistrictItem {
  code: number;
  name: string;
  division_type: string;
  codename: string;
  legacy_province_code: number;
  legacy_province_name: string;
}

export interface ProvinceDivisionsResponse {
  province_code: string;
  gso_v2_code: number;
  new_wards: AdminWardItem[];
  legacy_districts: LegacyDistrictItem[];
  counts: {
    new_wards_total: number;
    new_wards_matched: number;
    legacy_districts_total: number;
    legacy_districts_matched: number;
  };
  source_agency: string;
  official_url: string;
  is_live_synced: boolean;
}

export interface DistrictWardsResponse {
  district_code: number;
  district_name: string;
  wards: AdminWardItem[];
  total: number;
  source_agency: string;
  is_live_synced: boolean;
}

export interface LocatedLocalityResult {
  found: boolean;
  display_name: string;
  place_type: string;
  lat: number;
  lng: number;
  bbox: [number, number, number, number] | null;
  boundary_geojson?: GeoJSON.Polygon | GeoJSON.MultiPolygon | null;
  recommended_zoom: number;
  resolved_province_code?: string;
  resolved_province_name?: string;
  vn2000: {
    x_northing: number;
    y_easting: number;
    central_meridian_deg: number;
  };
  spatial_index: {
    quadkey_l16: string;
    h3_res8: string;
  };
  source: string;
}

export interface ProvinceBoundaryResult {
  province_code: string;
  province_name: string;
  bbox: [number, number, number, number];
  boundary_geojson: GeoJSON.Polygon | GeoJSON.MultiPolygon | null;
  source: string;
}

export type HistoryPlaceType =
  | "PROVINCE"
  | "WARD_2025"
  | "DISTRICT"
  | "STREET"
  | "FOOTPRINT"
  | "POINT"
  | "PARCEL"
  | "LOCATION";

export interface LocationHistoryRecord {
  history_id: string;
  user_id: string;
  province_code: string;
  province_name: string;
  place_title: string;
  place_subtitle: string | null;
  place_type: HistoryPlaceType;
  lat: number;
  lng: number;
  zoom: number;
  bbox: [number, number, number, number] | null;
  boundary_geojson: GeoJSON.Polygon | GeoJSON.MultiPolygon | null;
  vn2000_x: number | null;
  vn2000_y: number | null;
  central_meridian_deg: number | null;
  planning_alert_level: PlanningAlertLevel | null;
  planning_land_code: string | null;
  is_pinned: boolean;
  note: string | null;
  created_at: string;
  updated_at: string;
}

export interface SaveLocationHistoryInput {
  province_code: string;
  province_name?: string;
  place_title: string;
  place_subtitle?: string | null;
  place_type?: HistoryPlaceType;
  lat: number;
  lng: number;
  zoom?: number;
  bbox?: [number, number, number, number] | null;
  boundary_geojson?: GeoJSON.Polygon | GeoJSON.MultiPolygon | null;
  vn2000_x?: number | null;
  vn2000_y?: number | null;
  central_meridian_deg?: number | null;
  planning_alert_level?: PlanningAlertLevel | null;
  planning_land_code?: string | null;
  is_pinned?: boolean;
  note?: string | null;
}

export interface LocationSuggestionItem {
  id: string;
  title: string;
  subtitle: string;
  category: string;
  lat: number;
  lng: number;
  bbox: [number, number, number, number] | null;
  recommended_zoom: number;
  province_code: string;
  province_name: string;
  source: string;
}

export interface MatchedStatePriceSummary {
  price_id: string;
  street_name: string;
  segment: string;
  land_code: string;
  vt1_vnd_sqm: number;
  vt2_vnd_sqm: number | null;
  vt3_vnd_sqm: number | null;
  vt4_vnd_sqm: number | null;
  legal_document: string;
  source_agency: string;
  effective_date: string;
  official_url: string;
}

export interface StreetIntersectionItem {
  street_id: string;
  street_name: string;
  road_class_vi: string;
  lat: number;
  lng: number;
  vn2000_x: number;
  vn2000_y: number;
}

export interface ConnectedAlleyItem {
  street_id: string;
  name: string;
  estimated_width_m: number;
  lat: number;
  lng: number;
}

export interface StreetAddressPointItem {
  id: string;
  house_number: string | null;
  street_name: string | null;
  name: string | null;
  category_vi: string;
  lat: number;
  lng: number;
  vn2000_x: number;
  vn2000_y: number;
}

export interface MicroPoiItem {
  poi_id: string;
  name: string;
  category: string;
  category_vi: string;
  house_number: string | null;
  street_name: string | null;
  lat: number;
  lng: number;
  vn2000_x: number;
  vn2000_y: number;
}

export interface MicroStreetItem {
  street_id: string;
  name: string;
  is_named?: boolean;
  highway_type?: string;
  road_class: string;
  road_class_vi: string;
  measured_width_m?: number | null;
  estimated_width_m: number;
  width_source?: "OSM_MEASURED" | "CLASS_ESTIMATE";
  lanes?: number | null;
  surface_vi?: string | null;
  oneway_vi?: string | null;
  maxspeed?: string | null;
  lit?: boolean | null;
  sidewalk_vi?: string | null;
  is_bridge?: boolean;
  is_tunnel?: boolean;
  route_ref?: string | null;
  alt_name?: string | null;
  old_name?: string | null;
  segment_count?: number;
  total_length_m: number;
  distance_from_center_m: number;
  center_lat: number;
  center_lng: number;
  start_wgs84?: [number, number];
  end_wgs84?: [number, number];
  start_vn2000?: { x_northing: number; y_easting: number };
  end_vn2000?: { x_northing: number; y_easting: number };
  bbox?: [number, number, number, number];
  vn2000_center: {
    x_northing: number;
    y_easting: number;
    central_meridian_deg: number;
  };
  intersections?: StreetIntersectionItem[];
  connected_alleys?: ConnectedAlleyItem[];
  address_points?: StreetAddressPointItem[];
  lot_count?: number;
  segments: [number, number][][];
  matched_state_price: MatchedStatePriceSummary | null;
}

export interface FootprintEdgeDetail {
  edge_index: number;
  from_v: number;
  to_v: number;
  length_m: number;
  azimuth_deg: number;
  midpoint_wgs84: [number, number];
  is_frontage: boolean;
}

export interface MicroFootprintItem {
  footprint_id: string;
  label: string;
  house_number?: string | null;
  building_type_vi?: string;
  area_sqm: number;
  perimeter_m: number;
  frontage_width_m?: number | null;
  depth_m?: number | null;
  facing_azimuth_deg?: number | null;
  facing_direction_vi?: string | null;
  frontage_midpoint_wgs84?: [number, number] | null;
  street_snap_point_wgs84?: [number, number] | null;
  vertex_count: number;
  edges_m: number[];
  edge_details?: FootprintEdgeDetail[];
  height_m?: number;
  levels?: number | null;
  polylabel_wgs84: [number, number];
  inscribed_radius_m: number;
  min_label_zoom: number;
  vn2000_center: {
    x_northing: number;
    y_easting: number;
    central_meridian_deg: number;
  };
  vn2000_vertices: ParcelVertexVN2000[];
  wgs84_ring: [number, number][];
  nearest_street_name: string | null;
  distance_to_street_m: number | null;
  auto_vt_position: {
    tier: string;
    label_vi: string;
    estimated_width_m: number | null;
  };
  matched_state_price: MatchedStatePriceSummary | null;
  h3_res10: string;
  quadkey_l18: string;
  geometry_source: string;
}

export interface MicroExploreResponse {
  province_code: string;
  province_name: string;
  central_meridian_deg: number;
  center: { lat: number; lng: number };
  radius_m: number;
  lod_tier: string;
  streets: MicroStreetItem[];
  footprints: MicroFootprintItem[];
  pois?: MicroPoiItem[];
  address_nodes?: StreetAddressPointItem[];
  counts: {
    streets: number;
    named_streets?: number;
    footprints: number;
    pois?: number;
    address_nodes?: number;
  };
  overpass_available: boolean;
  cache: string;
  source_notice?: string;
  message?: string;
}

export interface InspectedPointResult {
  province_code: string;
  province_name: string;
  official_portal_url: string;
  wgs84: { lat: number; lng: number };
  vn2000: {
    x_northing: number;
    y_easting: number;
    central_meridian_deg: number;
    zone_width_deg: number;
  };
  spatial_index: {
    quadkey_l18: string;
    h3_res10: string;
  };
  address: {
    house_number: string | null;
    road: string | null;
    ward_or_suburb: string | null;
    district: string | null;
    display_name: string;
  };
  matched_state_price: MatchedStatePriceSummary | null;
  price_sync_status: "OFFICIAL_SYNCED" | "UNSYNCED";
}

export type PlanningAlertLevel =
  | "OFFICIAL_VERIFIED"
  | "ACQUISITION_RISK_ALERT"
  | "MULTI_SOURCE_INFERRED"
  | "UNPUBLISHED_ALERT";

export interface PlanningSourceCheck {
  source_id: string;
  source_name: string;
  tier: string;
  status: "MATCHED" | "PARTIAL" | "NO_COVERAGE" | "OUT_OF_COVERAGE" | "UNAVAILABLE";
  latency_ms: number;
  land_code: string | null;
  label_vi: string;
  detail_vi: string;
  official_url: string;
}

export interface SurroundingZoneItem {
  zone_id: string;
  land_code: string;
  zone_name: string;
  hex_color: string;
  is_public_acquisition: boolean;
  geometry: GeoJSON.Polygon | GeoJSON.MultiPolygon | null;
}

export interface ViewportPlanningZoneItem {
  zone_id: string;
  land_code: string;
  land_name_vi: string;
  short_meaning: string;
  zone_name: string;
  hex_color: string;
  is_public_acquisition: boolean;
  is_official_state: boolean;
  source_label: string;
  area_sqm: number;
  label_point: [number, number];
  geometry: GeoJSON.Polygon | GeoJSON.MultiPolygon;
}

export interface ViewportPlanningLegendCode {
  land_code: string;
  name_vi: string;
  hex_color: string;
  is_public_acquisition: boolean;
  count: number;
}

export interface OfficialGovRasterOverlay {
  layer_id: string;
  name: string;
  source_agency: string;
  legal_document: string;
  official_url: string;
  tile_url: string;
  bounds: [number, number, number, number];
}

export interface FieldContextObservation {
  is_official_planning: false;
  notice_vi: string;
  road_name: string | null;
  road_distance_m: number | null;
  house_number: string | null;
  ward_name: string | null;
  address_display: string | null;
  satellite_surface_vi: string | null;
}

export interface LiveOfficialPlanningProvince {
  province_code: string;
  label_vi: string;
  lat: number;
  lng: number;
  zoom: number;
}

export interface ViewportPlanningResponse {
  province_code: string;
  province_name: string;
  center: { lat: number; lng: number };
  radius_m: number;
  has_official_coverage?: boolean;
  zone_count: number;
  official_zone_count: number;
  zones: ViewportPlanningZoneItem[];
  official_raster_overlay?: OfficialGovRasterOverlay | null;
  live_official_provinces?: LiveOfficialPlanningProvince[];
  legend_codes: ViewportPlanningLegendCode[];
  official_portal_url?: string;
  no_official_notice_vi?: string | null;
  cache: string;
  latency_ms: number;
}

export interface DecodedLandUseDetail extends LandUseCodeSpec {
  short_meaning: string;
  action_summary: string;
  risk_badge: string;
}

export interface UnpublishedPlanningAlert {
  is_alert: boolean;
  alert_code: string;
  severity: string;
  title_vi: string;
  summary_vi: string;
  possible_reasons_vi: string[];
  recommended_actions: Array<{ label: string; url: string }>;
}

export interface FastPlanningZoneDetail extends SourceProvenance {
  zoning_id: string;
  zone_name: string;
  planning_period: string;
  plan_scale: string;
  land_use: DecodedLandUseDetail;
}

export interface FastPlanningLookupResult {
  lookup_mode: string;
  cache?: string;
  latency_ms: number;
  client_rtt_ms?: number;
  index_version?: number;
  province_code: string;
  province_name: string;
  road_name?: string | null;
  road_distance_m?: number | null;
  ward_name?: string | null;
  nearby_streets?: string[];
  field_context?: FieldContextObservation | null;
  official_raster_overlay?: OfficialGovRasterOverlay | null;
  live_official_provinces?: LiveOfficialPlanningProvince[];
  wgs84: { lat: number; lng: number };
  vn2000: {
    x_northing: number;
    y_easting: number;
    central_meridian_deg: number;
  };
  spatial_index: {
    quadkey_l16: string;
    h3_res9: string;
  };
  is_official_public_data: boolean;
  alert_level: PlanningAlertLevel;
  alert_headline_vi: string;
  primary_zone: FastPlanningZoneDetail | null;
  all_matched_zones: Array<{
    zoning_id: string;
    zone_name: string;
    land_use: DecodedLandUseDetail;
    legal_document: string;
  }>;
  matched_geojson?: GeoJSON.Polygon | GeoJSON.MultiPolygon | null;
  surrounding_zones?: SurroundingZoneItem[];
  sources_checked?: PlanningSourceCheck[];
  matched_source_count?: number;
  total_sources_checked?: number;
  unpublished_alert: UnpublishedPlanningAlert | null;
  official_portal_url: string;
  national_portal_url: string;
  available_sources: DataSourceRecord[];
}

export interface MarketListingSample {
  list_id: number;
  subject: string;
  price_vnd: number;
  size_sqm: number;
  price_vnd_sqm: number;
  category_id: number;
  category_vi: string;
  street_name: string | null;
  ward_name: string | null;
  area_name: string | null;
  region_name: string | null;
  lat: number | null;
  lng: number | null;
  distance_m: number | null;
  posted_date: string | null;
  seller_name: string | null;
  is_owner_direct: boolean;
  listing_url: string;
}

export interface AreaPriceBenchmarkResponse {
  province_code: string | null;
  province_name: string;
  query: string | null;
  property_type: "ALL" | "LAND" | "HOUSE" | "APARTMENT";
  property_type_vi: string;
  official_state_price: {
    sync_status: "OFFICIAL_SYNCED" | "UNSYNCED";
    match_scope: "EXACT_ROUTE_OR_WARD" | "PROVINCE_VERIFIED_ROUTES" | "UNSYNCED";
    record_count: number;
    avg_vt1_vnd_sqm: number | null;
    min_vt1_vnd_sqm: number | null;
    max_vt1_vnd_sqm: number | null;
    top_routes: StateLandPriceRecord[];
    decisions: Array<{
      legal_document: string;
      source_agency: string;
      effective_date: string;
      official_url: string;
    }>;
    no_official_source_message: string | null;
  };
  market_seller_average: {
    sample_count: number;
    avg_vnd_sqm: number | null;
    median_vnd_sqm: number | null;
    p25_vnd_sqm: number | null;
    p75_vnd_sqm: number | null;
    min_vnd_sqm: number | null;
    max_vnd_sqm: number | null;
    land_avg_vnd_sqm: number | null;
    land_sample_count: number;
    house_avg_vnd_sqm: number | null;
    house_sample_count: number;
    apartment_avg_vnd_sqm: number | null;
    apartment_sample_count: number;
    total_active_listings: number;
    scope_label_vi: string;
    source_name: string;
    source_url: string;
    methodology_vi: string;
    sample_listings: MarketListingSample[];
  };
  decision_comparison: {
    has_both_benchmarks: boolean;
    market_avg_vnd_sqm: number | null;
    state_avg_vt1_vnd_sqm: number | null;
    market_to_state_ratio: number | null;
    market_vs_state_diff_pct: number | null;
    interpretation_vi: string;
  };
  disclaimer: string;
  cache: string;
  latency_ms: number;
}

export interface FastPlanningRegionSummary {
  lookup_mode: string;
  latency_ms: number;
  province_code: string;
  province_name: string;
  is_official_public_data: boolean;
  alert_level: PlanningAlertLevel;
  total_zoning_polygons: number;
  acquisition_risk_polygons: number;
  land_code_breakdown: Array<{
    land_use: DecodedLandUseDetail;
    polygon_count: number;
    total_area_sqm: number;
  }>;
  official_portal_url: string;
  national_portal_url: string;
  available_sources: DataSourceRecord[];
}
