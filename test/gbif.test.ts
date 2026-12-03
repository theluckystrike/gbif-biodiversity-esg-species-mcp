import { describe, expect, it } from 'vitest';
import {
  getCountryBiodiversityStats,
  getSpeciesProfile,
  InputError,
  searchDatasets,
  searchOccurrences,
  searchSpecies,
} from '../src/core.js';
import { normalizeProtocolVersion } from '../src/worker.js';
import { TOOL_INFO } from '../src/tools.js';
import type { FetchText } from '../src/types.js';

const SPECIES_SEARCH = JSON.stringify({
  count: 25,
  results: [
    {
      key: 5219404,
      nubKey: 5219404,
      scientificName: 'Panthera leo (Linnaeus, 1758)',
      canonicalName: 'Panthera leo',
      rank: 'SPECIES',
      taxonomicStatus: 'ACCEPTED',
      kingdom: 'Animalia',
      phylum: 'Chordata',
      class: 'Mammalia',
      order: 'Carnivora',
      family: 'Felidae',
      genus: 'Panthera',
      numDescendants: 12,
    },
  ],
});

const SPECIES_DETAIL = JSON.stringify({
  key: 5219404,
  scientificName: 'Panthera leo (Linnaeus, 1758)',
  canonicalName: 'Panthera leo',
  authorship: '(Linnaeus, 1758)',
  rank: 'SPECIES',
  taxonomicStatus: 'ACCEPTED',
  kingdom: 'Animalia',
  phylum: 'Chordata',
  class: 'Mammalia',
  order: 'Carnivora',
  family: 'Felidae',
  genus: 'Panthera',
  species: 'Panthera leo',
  numDescendants: 12,
});

const VERNACULAR = JSON.stringify({
  results: [{ vernacularName: 'Lion', language: 'eng', source: 'GBIF' }],
});

const IUCN = JSON.stringify({ category: 'VULNERABLE', code: 'VU' });

const OCC_SEARCH = JSON.stringify({
  count: 14500,
  results: [
    {
      key: 99887766,
      scientificName: 'Panthera leo (Linnaeus, 1758)',
      species: 'Panthera leo',
      taxonKey: 5219404,
      countryCode: 'KE',
      stateProvince: 'Narok',
      decimalLatitude: -1.4061,
      decimalLongitude: 35.0085,
      eventDate: '2025-07-12',
      year: 2025,
      basisOfRecord: 'HUMAN_OBSERVATION',
      datasetKey: '50c9509d-22c7-4a22-a47d-8c48425ef4a7',
      iucnRedListCategory: 'VU',
    },
  ],
});

const COUNTRY_STATS = JSON.stringify({
  count: 1200000,
  results: [],
  facets: [
    { field: 'KINGDOM_KEY', counts: [{ name: '1', count: 900000 }, { name: '6', count: 250000 }] },
    { field: 'BASIS_OF_RECORD', counts: [{ name: 'HUMAN_OBSERVATION', count: 1000000 }] },
    { field: 'IUCN_RED_LIST_CATEGORY', counts: [{ name: 'LC', count: 800000 }, { name: 'VU', count: 12000 }] },
  ],
});

const DATASETS = JSON.stringify({
  count: 420,
  results: [
    {
      key: '82d43810-f762-11e1-a439-00145eb45e9a',
      title: 'Ontario Breeding Bird Atlas',
      type: 'OCCURRENCE',
      doi: '10.15468/vnywq4',
      publishingOrganizationTitle: 'Birds Canada',
      publishingCountry: 'CA',
      recordCount: 512000,
      license: 'CC_BY_4_0',
      description: 'Bird observations from Ontario.',
    },
  ],
});

const mockFetch: FetchText = async (url) => {
  if (url.includes('/species/search')) return SPECIES_SEARCH;
  if (url.includes('/vernacularNames')) return VERNACULAR;
  if (url.includes('/iucnRedListCategory')) return IUCN;
  if (url.includes('/species/5219404')) return SPECIES_DETAIL;
  if (url.includes('/occurrence/search') && url.includes('limit=0')) return COUNTRY_STATS;
  if (url.includes('/occurrence/search')) return OCC_SEARCH;
  if (url.includes('/dataset/search')) return DATASETS;
  throw new Error(`Unexpected URL: ${url}`);
};

describe('gbif-biodiversity-esg-species-mcp', () => {
  it('registers all 5 expected tools', () => {
    expect(TOOL_INFO.map((t) => t.name)).toEqual([
      'search_species',
      'get_species_profile',
      'search_occurrences',
      'get_country_biodiversity_stats',
      'search_datasets',
    ]);
  });

  it('searchSpecies returns mapped GBIF Backbone taxa', async () => {
    const res = await searchSpecies(mockFetch, { query: 'Panthera leo', rank: 'species' });
    expect(res.total_matches).toBe(25);
    expect(res.species[0].key).toBe(5219404);
    expect(res.source_url).toContain('rank=SPECIES');
  });

  it('searchSpecies rejects empty query', async () => {
    await expect(searchSpecies(mockFetch, { query: '   ' })).rejects.toThrow(InputError);
  });

  it('getSpeciesProfile combines taxon, vernacular names, and IUCN category', async () => {
    const res = await getSpeciesProfile(mockFetch, { taxon_key: 5219404 });
    expect(res.iucn_red_list_category).toBe('VULNERABLE');
    expect(res.vernacular_names[0].name).toBe('Lion');
    expect(res.taxonomy.family).toBe('Felidae');
  });

  it('getSpeciesProfile rejects invalid taxon_key', async () => {
    await expect(getSpeciesProfile(mockFetch, { taxon_key: 0 })).rejects.toThrow(InputError);
  });

  it('searchOccurrences returns georeferenced records', async () => {
    const res = await searchOccurrences(mockFetch, { taxon_key: 5219404, country: 'ke', has_coordinate: true });
    expect(res.count).toBe(1);
    expect(res.occurrences[0].country_code).toBe('KE');
    expect(res.occurrences[0].decimal_latitude).toBe(-1.4061);
  });

  it('searchOccurrences rejects invalid country code', async () => {
    await expect(searchOccurrences(mockFetch, { country: 'Kenya' })).rejects.toThrow(InputError);
  });

  it('getCountryBiodiversityStats maps kingdom names and IUCN facets', async () => {
    const res = await getCountryBiodiversityStats(mockFetch, { country: 'ke' });
    expect(res.total_occurrences).toBe(1200000);
    expect(res.by_kingdom[0].kingdom).toBe('Animalia');
    expect(res.by_iucn_category[1]).toEqual({ category: 'VU', count: 12000 });
  });

  it('getCountryBiodiversityStats rejects invalid year', async () => {
    await expect(getCountryBiodiversityStats(mockFetch, { country: 'KE', year: '2020-2025' })).rejects.toThrow(InputError);
  });

  it('searchDatasets returns dataset metadata and DOI', async () => {
    const res = await searchDatasets(mockFetch, { query: 'bird', type: 'OCCURRENCE', publishing_country: 'ca' });
    expect(res.count).toBe(1);
    expect(res.datasets[0].doi).toBe('10.15468/vnywq4');
  });

  it('normalizeProtocolVersion clamps 2026-07-28 to SDK version', () => {
    const req = new Request('https://example.com/mcp', {
      method: 'POST',
      headers: { 'mcp-protocol-version': '2026-07-28' },
    });
    const norm = normalizeProtocolVersion(req);
    expect(norm.headers.get('mcp-protocol-version')).not.toBe('2026-07-28');
  });
});
