# Loomwork

Canvas-first work management. The organizational hierarchy is the primary navigation surface.

## Run locally

Requires Node.js 22 or newer; no runtime dependencies.

```sh
npm start
# open http://localhost:4173
npm test
npm run benchmark
```

The prototype is a static ES-module web application. It contains synthetic organizations only. Choose **10k people** to exercise the larger data set, use the mouse wheel to zoom, drag to pan, click to inspect and double-click to focus a branch. Search also supports keyboard navigation through ordinary browser controls. Teams are collapsed initially; expand a selected team or use Expand all.

See [architecture](docs/architecture.md), [roadmap](docs/roadmap.md) and [agent instructions](AGENTS.md). Benchmark numbers are machine-dependent and do not establish browser frame rates. Authentication, real storage, authorization and task management are not implemented yet.
