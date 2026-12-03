# gbif-biodiversity-esg-species-mcp

Live GBIF Global Biodiversity Information Facility species taxonomy, IUCN Red List status, georeferenced occurrence records, country biodiversity statistics, and published datasets over Model Context Protocol (MCP). ESG teams, TNFD analysts, and environmental consultants can query global biodiversity records with zero API keys and zero sign-up. It works right away.

## Hosted endpoint

Point any Streamable HTTP MCP client at the free hosted Cloudflare Worker endpoint.

```text
https://gbif-biodiversity-esg-species-mcp.lipmichal.workers.dev/mcp
```

## Available tools

| Tool | Purpose |
| --- | --- |
| `search_species` | Search the GBIF Backbone Taxonomy by scientific or common name with optional rank and status filters |
| `get_species_profile` | Fetch full taxonomic classification, vernacular names, and IUCN Red List threat category for a taxon key |
| `search_occurrences` | Query georeferenced biodiversity observations by taxon key, scientific name, country, year, or basis of record |
| `get_country_biodiversity_stats` | Retrieve country-level occurrence counts split by kingdom, basis of record, and IUCN threat category |
| `search_datasets` | Search GBIF biodiversity datasets and publishers by keyword, dataset type, or publishing country |

## Client configuration

Add the remote URL to Claude Desktop, Cursor, or VS Code MCP settings.

```json
{
  "mcpServers": {
    "gbif-biodiversity-esg-species": {
      "url": "https://gbif-biodiversity-esg-species-mcp.lipmichal.workers.dev/mcp"
    }
  }
}
```

## Run locally over stdio

You can also run the server locally on Node 20 or newer over stdio.

```bash
npm install
npm run build
npm start
```

## Compliance and reliability

Every upstream request queries `api.gbif.org/v1` with an explicit `User-Agent` header and automatic retry on transient network or 5xx errors. Cloudflare edge caching applies only to HTTP 2xx responses, so upstream faults don't linger in cache. All five tools declare read-only, non-destructive, idempotent, open-world annotations, and the Worker negotiates protocol version `2026-07-28` down to the SDK version cleanly.

## More MCP Servers and Readiness Check

This server belongs to the public MCP directory maintained by MCPStamp and Zovo.

- [Free live-data MCP directory](https://www.mcpstamp.com/free-servers/) with hosted keyless endpoints and client setup guides.
- [Free MCP readiness checker](https://www.mcpstamp.com/check/) to score any MCP server for Claude, ChatGPT, and registry submission.
- [MCP Readiness Audit ($490)](https://www.mcpstamp.com/services/#audit) for teams shipping a production server who want a hands-on security, schema, and store review.
- [Zovo Pro MCP Bundle ($39 one-time)](https://mcp.zovo.one/buy/bundle?src=gh.gbif-biodiversity-esg-species-mcp) with hosted commercial servers and priority endpoints.
