# Local PostGIS GIS harness

The harness runs the real GIS Vercel handlers against a local PostGIS database and serves fake master/guest sessions plus small Praya customer and distribution datasets.

From `artifacts/pdam-tracker`, use separate terminals:

```sh
docker run -d --rm --name pgt -e POSTGRES_PASSWORD=x -p 55432:5432 postgis/postgis:16-3.4
```

```sh
source /home/ubuntu/.nvm/nvm.sh
nvm use 24.22.2
pnpm gis:harness:api
```

```sh
source /home/ubuntu/.nvm/nvm.sh
nvm use 24.22.2
PDAM_LOCAL_GIS_API=http://127.0.0.1:4171 pnpm dev
```

Open `http://127.0.0.1:5000/gis-map`. The local API listens on port `4171`, PostGIS on `55432`, and Vite on `5000`. The fake master session is the default. Open the same map with `?local-role=guest` to preview a quick-access session; guest API requests do not receive GIS network data.

Use `?local-role=master-nonadmin` to preview a staff account with the `master` module but without administrator access. Digitasi stays admin-only for that account.

Run the API/PostGIS verification suite in another terminal:

```sh
source /home/ubuntu/.nvm/nvm.sh
nvm use 24.22.2
pnpm gis:harness:verify
```

The default connection string is `postgresql://postgres:x@127.0.0.1:55432/postgres`. Override it with `PDAM_LOCAL_PG_URL`, or change the API and database ports with `LOCAL_GIS_API_PORT` and `PDAM_LOCAL_PG_URL`.
