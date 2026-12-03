// Pure domain logic for GBIF Global Biodiversity Information Facility v1 API.
import type { FetchText } from './types.js';

export const REPO = 'gbif-biodiversity-esg-species-mcp';
export const BUNDLE_URL = `https://mcp.zovo.one/buy/bundle?src=gh.${REPO}`;
export const CHECK_URL = 'https://www.mcpstamp.com/check/';
export const SERVICES_URL = 'https://www.mcpstamp.com/services/#audit';
export const FREE_SERVERS_URL = 'https://www.mcpstamp.com/free-servers/';

export const GBIF_BASE = 'https://api.gbif.org/v1';

export class InputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InputError';
  }
}

const KINGDOM_NAMES: Record<string, string> = {
  '0': 'incertae sedis',
  '1': 'Animalia',
  '2': 'Archaea',
  '3': 'Bacteria',
  '4': 'Chromista',
  '5': 'Fungi',
  '6': 'Plantae',
  '7': 'Protozoa',
  '8': 'Viruses',
};

export async function searchSpecies(
  fetchText: FetchText,
  args: {
    query: string;
    rank?: string;
    status?: string;
    highertaxon_key?: number;
    limit?: number;
  }
) {
  const q = args.query?.trim();
  if (!q) throw new InputError('query is required (e.g. "Panthera leo" or "Quercus").');
  const limit = Math.min(Math.max(Math.trunc(args.limit ?? 15), 1), 100);
  const params = new URLSearchParams({ q, limit: String(limit) });
  if (args.rank) params.set('rank', args.rank.trim().toUpperCase());
  if (args.status) params.set('status', args.status.trim().toUpperCase());
  if (args.highertaxon_key !== undefined) params.set('highertaxon_key', String(args.highertaxon_key));

  const url = `${GBIF_BASE}/species/search?${params.toString()}`;
  const raw = JSON.parse(await fetchText(url, { cacheTtl: 3600 }));
  const rows: any[] = Array.isArray(raw.results) ? raw.results : [];
  const species = rows.map((r) => ({
    key: r.key ?? null,
    nub_key: r.nubKey ?? null,
    scientific_name: r.scientificName ?? null,
    canonical_name: r.canonicalName ?? null,
    rank: r.rank ?? null,
    taxonomic_status: r.taxonomicStatus ?? null,
    kingdom: r.kingdom ?? null,
    phylum: r.phylum ?? null,
    class: r.class ?? null,
    order: r.order ?? null,
    family: r.family ?? null,
    genus: r.genus ?? null,
    num_descendants: r.numDescendants ?? null,
  }));

  const summary =
    species.length === 0
      ? `No GBIF taxa matched "${q}".`
      : `Found ${raw.count ?? species.length} GBIF taxa for "${q}", returning ${species.length}. Top match: ${species[0].scientific_name} (key ${species[0].key}, ${species[0].rank ?? 'N/A'}).`;

  return {
    summary,
    query: q,
    total_matches: raw.count ?? species.length,
    count: species.length,
    source_url: url,
    species,
  };
}

export async function getSpeciesProfile(fetchText: FetchText, args: { taxon_key: number }) {
  const key = Math.trunc(args.taxon_key);
  if (!Number.isFinite(key) || key <= 0) {
    throw new InputError('taxon_key must be a positive GBIF species key integer (e.g. 5219404).');
  }
  const baseUrl = `${GBIF_BASE}/species/${key}`;
  const vernUrl = `${GBIF_BASE}/species/${key}/vernacularNames?limit=15`;
  const iucnUrl = `${GBIF_BASE}/species/${key}/iucnRedListCategory`;

  const [taxonRaw, vernRaw, iucnRaw] = await Promise.all([
    fetchText(baseUrl, { cacheTtl: 86400 }).then((t) => JSON.parse(t)),
    fetchText(vernUrl, { cacheTtl: 86400 })
      .then((t) => JSON.parse(t))
      .catch(() => ({ results: [] })),
    fetchText(iucnUrl, { cacheTtl: 86400 })
      .then((t) => JSON.parse(t))
      .catch(() => null),
  ]);

  const vernaculars = Array.isArray(vernRaw?.results)
    ? vernRaw.results.slice(0, 10).map((v: any) => ({
        name: v.vernacularName ?? null,
        language: v.language ?? null,
        source: v.source ?? null,
      }))
    : [];

  const iucnCategory = iucnRaw?.category ?? iucnRaw?.code ?? null;
  const summary = `GBIF taxon ${key}: ${taxonRaw.scientificName ?? 'Unknown'} (${taxonRaw.rank ?? 'N/A'}, ${taxonRaw.taxonomicStatus ?? 'N/A'}) in ${taxonRaw.kingdom ?? 'N/A'} > ${taxonRaw.family ?? 'N/A'}${iucnCategory ? `, IUCN Red List: ${iucnCategory}` : ''}.`;

  return {
    summary,
    taxon_key: key,
    scientific_name: taxonRaw.scientificName ?? null,
    canonical_name: taxonRaw.canonicalName ?? null,
    authorship: taxonRaw.authorship ?? null,
    rank: taxonRaw.rank ?? null,
    taxonomic_status: taxonRaw.taxonomicStatus ?? null,
    iucn_red_list_category: iucnCategory,
    taxonomy: {
      kingdom: taxonRaw.kingdom ?? null,
      phylum: taxonRaw.phylum ?? null,
      class: taxonRaw.class ?? null,
      order: taxonRaw.order ?? null,
      family: taxonRaw.family ?? null,
      genus: taxonRaw.genus ?? null,
      species: taxonRaw.species ?? null,
    },
    num_descendants: taxonRaw.numDescendants ?? null,
    vernacular_names: vernaculars,
    source_url: baseUrl,
  };
}

export async function searchOccurrences(
  fetchText: FetchText,
  args: {
    taxon_key?: number;
    scientific_name?: string;
    country?: string;
    year?: string;
    has_coordinate?: boolean;
    basis_of_record?: string;
    limit?: number;
  } = {}
) {
  const params = new URLSearchParams();
  if (args.taxon_key !== undefined) {
    if (!Number.isFinite(args.taxon_key) || args.taxon_key <= 0) {
      throw new InputError('taxon_key must be a positive integer.');
    }
    params.set('taxonKey', String(Math.trunc(args.taxon_key)));
  }
  if (args.scientific_name) params.set('scientificName', args.scientific_name.trim());
  if (args.country) {
    const cc = args.country.trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(cc)) throw new InputError('country must be a 2-letter ISO 3166-1 alpha-2 code (e.g. "US", "BR", "DE").');
    params.set('country', cc);
  }
  if (args.year) {
    const y = args.year.trim();
    if (!/^\d{4}(,\d{4})?$/.test(y)) throw new InputError('year must be YYYY or YYYY,YYYY range.');
    params.set('year', y);
  }
  if (args.has_coordinate !== undefined) params.set('hasCoordinate', String(args.has_coordinate));
  if (args.basis_of_record) params.set('basisOfRecord', args.basis_of_record.trim().toUpperCase());
  const limit = Math.min(Math.max(Math.trunc(args.limit ?? 20), 1), 100);
  params.set('limit', String(limit));

  const url = `${GBIF_BASE}/occurrence/search?${params.toString()}`;
  const raw = JSON.parse(await fetchText(url, { cacheTtl: 600 }));
  const rows: any[] = Array.isArray(raw.results) ? raw.results : [];
  const occurrences = rows.map((r) => ({
    key: r.key ?? null,
    scientific_name: r.scientificName ?? null,
    species: r.species ?? null,
    taxon_key: r.taxonKey ?? null,
    country_code: r.countryCode ?? null,
    state_province: r.stateProvince ?? null,
    decimal_latitude: typeof r.decimalLatitude === 'number' ? r.decimalLatitude : null,
    decimal_longitude: typeof r.decimalLongitude === 'number' ? r.decimalLongitude : null,
    event_date: r.eventDate ?? null,
    year: r.year ?? null,
    basis_of_record: r.basisOfRecord ?? null,
    dataset_key: r.datasetKey ?? null,
    iucn_red_list_category: r.iucnRedListCategory ?? null,
  }));

  const summary =
    occurrences.length === 0
      ? 'No GBIF occurrence records matched the requested filters.'
      : `Found ${raw.count ?? occurrences.length} GBIF occurrence record(s), returning ${occurrences.length}. First record: ${occurrences[0].scientific_name} in ${occurrences[0].country_code ?? 'N/A'} (${occurrences[0].year ?? 'N/A'}).`;

  return {
    summary,
    total_matches: raw.count ?? occurrences.length,
    count: occurrences.length,
    source_url: url,
    occurrences,
  };
}

export async function getCountryBiodiversityStats(fetchText: FetchText, args: { country: string; year?: string }) {
  const cc = args.country?.trim().toUpperCase();
  if (!cc || !/^[A-Z]{2}$/.test(cc)) {
    throw new InputError('country must be a 2-letter ISO 3166-1 alpha-2 code (e.g. "US", "BR", "KE").');
  }
  const params = new URLSearchParams({
    country: cc,
    limit: '0',
  });
  params.append('facet', 'basisOfRecord');
  params.append('facet', 'kingdomKey');
  params.append('facet', 'iucnRedListCategory');
  if (args.year) {
    const y = args.year.trim();
    if (!/^\d{4}(,\d{4})?$/.test(y)) throw new InputError('year must be YYYY or YYYY,YYYY range.');
    params.set('year', y);
  }

  const url = `${GBIF_BASE}/occurrence/search?${params.toString()}`;
  const raw = JSON.parse(await fetchText(url, { cacheTtl: 3600 }));
  const facets: any[] = Array.isArray(raw.facets) ? raw.facets : [];
  const getFacet = (field: string) => {
    const f = facets.find((x) => x.field === field);
    return Array.isArray(f?.counts) ? f.counts : [];
  };

  const byKingdom = getFacet('KINGDOM_KEY').map((c: any) => ({
    kingdom_key: c.name,
    kingdom: KINGDOM_NAMES[String(c.name)] ?? `Kingdom ${c.name}`,
    count: c.count,
  }));
  const byBasis = getFacet('BASIS_OF_RECORD').map((c: any) => ({
    basis_of_record: c.name,
    count: c.count,
  }));
  const byIucn = getFacet('IUCN_RED_LIST_CATEGORY').map((c: any) => ({
    category: c.name,
    count: c.count,
  }));

  const total = raw.count ?? 0;
  const summary = `GBIF biodiversity stats for ${cc}${args.year ? ` (${args.year})` : ''}: ${total.toLocaleString('en-US')} total occurrence records across ${byKingdom.length} kingdoms and ${byIucn.length} IUCN categories.`;

  return {
    summary,
    country: cc,
    year: args.year ?? null,
    total_occurrences: total,
    by_kingdom: byKingdom,
    by_basis_of_record: byBasis,
    by_iucn_category: byIucn,
    source_url: url,
  };
}

export async function searchDatasets(
  fetchText: FetchText,
  args: { query?: string; type?: 'OCCURRENCE' | 'CHECKLIST' | 'METADATA' | 'SAMPLING_EVENT'; publishing_country?: string; limit?: number } = {}
) {
  const params = new URLSearchParams();
  if (args.query) params.set('q', args.query.trim());
  if (args.type) params.set('type', args.type);
  if (args.publishing_country) {
    const cc = args.publishing_country.trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(cc)) throw new InputError('publishing_country must be a 2-letter ISO code.');
    params.set('publishingCountry', cc);
  }
  const limit = Math.min(Math.max(Math.trunc(args.limit ?? 15), 1), 100);
  params.set('limit', String(limit));

  const url = `${GBIF_BASE}/dataset/search?${params.toString()}`;
  const raw = JSON.parse(await fetchText(url, { cacheTtl: 3600 }));
  const rows: any[] = Array.isArray(raw.results) ? raw.results : [];
  const datasets = rows.map((d) => ({
    key: d.key ?? null,
    title: d.title ?? null,
    type: d.type ?? null,
    doi: d.doi ?? null,
    publishing_organization: d.publishingOrganizationTitle ?? null,
    publishing_country: d.publishingCountry ?? null,
    record_count: d.recordCount ?? null,
    license: d.license ?? null,
    description: d.description ? String(d.description).slice(0, 400) : null,
  }));

  const summary =
    datasets.length === 0
      ? 'No GBIF datasets matched the search criteria.'
      : `Found ${raw.count ?? datasets.length} GBIF dataset(s), returning ${datasets.length}. Top dataset: ${datasets[0].title ?? 'Untitled'}.`;

  return {
    summary,
    total_matches: raw.count ?? datasets.length,
    count: datasets.length,
    source_url: url,
    datasets,
  };
}
