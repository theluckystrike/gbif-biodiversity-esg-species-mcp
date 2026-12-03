// Tool registry shared by the stdio and Cloudflare Worker entries.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  getCountryBiodiversityStats,
  getSpeciesProfile,
  InputError,
  REPO,
  searchDatasets,
  searchOccurrences,
  searchSpecies,
} from './core.js';
import type { FetchText } from './types.js';

export const VERSION = '1.0.0';

export const META = {
  alias: 'gbif-biodiversity-esg-species',
  metaDescription:
    'Live GBIF Global Biodiversity Information Facility species taxonomy, IUCN profiles, georeferenced occurrences, country biodiversity stats, and datasets over MCP.',
  intro:
    'Live GBIF biodiversity species taxonomy, IUCN Red List status, georeferenced occurrence records, country biodiversity stats, and publisher datasets for ESG and TNFD reporting.',
};

export const TOOL_INFO = [
  {
    name: 'search_species',
    blurb: 'Search the GBIF Backbone Taxonomy by scientific or common name with optional rank and status filters.',
  },
  {
    name: 'get_species_profile',
    blurb: 'Fetch a full GBIF species taxonomy profile, vernacular names, and IUCN Red List threat category by taxon key.',
  },
  {
    name: 'search_occurrences',
    blurb: 'Query georeferenced biodiversity occurrence observations by taxon key, scientific name, country, year, or basis of record.',
  },
  {
    name: 'get_country_biodiversity_stats',
    blurb: 'Retrieve country-level GBIF occurrence counts broken down by kingdom, basis of record, and IUCN threat category.',
  },
  {
    name: 'search_datasets',
    blurb: 'Search GBIF biodiversity datasets and publishers by keyword, dataset type, or publishing country.',
  },
];

const RO = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true } as const;

function ok(data: Record<string, unknown> & { summary: string }) {
  return {
    content: [{ type: 'text' as const, text: `${data.summary}\n\n${JSON.stringify(data, null, 2)}` }],
    structuredContent: data,
  };
}

function fail(e: unknown) {
  const msg = e instanceof Error ? e.message : String(e);
  return {
    isError: true,
    content: [{ type: 'text' as const, text: `${e instanceof InputError ? 'Error' : 'Upstream GBIF API error'}: ${msg}` }],
  };
}

const wrap = <A>(fn: (a: A) => Promise<Record<string, unknown> & { summary: string }>) => async (a: A) => {
  try {
    return ok(await fn(a));
  } catch (e) {
    return fail(e);
  }
};

export function createServer(fetchText: FetchText): McpServer {
  const server = new McpServer({ name: REPO, version: VERSION });

  server.registerTool(
    'search_species',
    {
      title: 'Search GBIF species taxonomy',
      description:
        'Search the GBIF Backbone Taxonomy by scientific or common name, returning taxon keys, rank, taxonomic status, and full hierarchy.',
      inputSchema: {
        query: z.string().min(1).describe('Species or taxon search query (e.g. "Panthera leo", "Quercus robur").'),
        rank: z.string().optional().describe('Optional taxonomic rank filter (e.g. "SPECIES", "GENUS", "FAMILY").'),
        status: z.string().optional().describe('Optional taxonomic status filter (e.g. "ACCEPTED", "SYNONYM").'),
        highertaxon_key: z.number().int().positive().optional().describe('Optional parent taxon key to scope results.'),
        limit: z.number().int().min(1).max(100).optional().describe('Maximum taxa to return (default 15).'),
      },
      annotations: { title: 'Search GBIF species taxonomy', ...RO },
    },
    wrap((a: any) => searchSpecies(fetchText, a))
  );

  server.registerTool(
    'get_species_profile',
    {
      title: 'Get GBIF species profile and IUCN status',
      description:
        'Retrieve full taxonomic classification, vernacular names, and IUCN Red List threat category for a GBIF taxon key.',
      inputSchema: {
        taxon_key: z.number().int().positive().describe('GBIF taxon key integer (e.g. 5219404 for Panthera leo).'),
      },
      annotations: { title: 'Get GBIF species profile and IUCN status', ...RO },
    },
    wrap((a: any) => getSpeciesProfile(fetchText, a))
  );

  server.registerTool(
    'search_occurrences',
    {
      title: 'Search GBIF biodiversity occurrences',
      description:
        'Search georeferenced species occurrence records across GBIF by taxon key, scientific name, ISO country code, year, and basis of record.',
      inputSchema: {
        taxon_key: z.number().int().positive().optional().describe('GBIF taxon key (e.g. 5219404).'),
        scientific_name: z.string().optional().describe('Scientific name filter (e.g. "Panthera leo").'),
        country: z.string().length(2).optional().describe('2-letter ISO 3166-1 alpha-2 country code (e.g. "US", "BR", "KE").'),
        year: z.string().optional().describe('Single year "YYYY" or range "YYYY,YYYY" (e.g. "2020,2026").'),
        has_coordinate: z.boolean().optional().describe('Filter to georeferenced records with latitude/longitude.'),
        basis_of_record: z.string().optional().describe('e.g. "HUMAN_OBSERVATION", "PRESERVED_SPECIMEN", "MACHINE_OBSERVATION".'),
        limit: z.number().int().min(1).max(100).optional().describe('Maximum records to return (default 20).'),
      },
      annotations: { title: 'Search GBIF biodiversity occurrences', ...RO },
    },
    wrap((a: any) => searchOccurrences(fetchText, a))
  );

  server.registerTool(
    'get_country_biodiversity_stats',
    {
      title: 'Get country-level GBIF biodiversity stats',
      description:
        'Fetch total GBIF occurrence counts and faceted breakdowns by kingdom, basis of record, and IUCN Red List category for a country.',
      inputSchema: {
        country: z.string().length(2).describe('2-letter ISO 3166-1 alpha-2 country code (e.g. "US", "BR", "CR").'),
        year: z.string().optional().describe('Optional year "YYYY" or range "YYYY,YYYY".'),
      },
      annotations: { title: 'Get country-level GBIF biodiversity stats', ...RO },
    },
    wrap((a: any) => getCountryBiodiversityStats(fetchText, a))
  );

  server.registerTool(
    'search_datasets',
    {
      title: 'Search GBIF biodiversity datasets',
      description:
        'Search GBIF published biodiversity datasets, checklists, and sampling event studies by keyword, type, or publishing country.',
      inputSchema: {
        query: z.string().optional().describe('Keyword search query (e.g. "coral reef", "bird atlas").'),
        type: z.enum(['OCCURRENCE', 'CHECKLIST', 'METADATA', 'SAMPLING_EVENT']).optional().describe('GBIF dataset type filter.'),
        publishing_country: z.string().length(2).optional().describe('2-letter ISO publishing country code.'),
        limit: z.number().int().min(1).max(100).optional().describe('Maximum datasets to return (default 15).'),
      },
      annotations: { title: 'Search GBIF biodiversity datasets', ...RO },
    },
    wrap((a: any) => searchDatasets(fetchText, a))
  );

  return server;
}
