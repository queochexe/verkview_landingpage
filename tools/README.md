# Screenshot tooling

Real product screenshots for the landing page (`images/`), captured from the local app.
Re-capture after every release so the marketing shots never drift from the product.

## One-time: seed the demo account (already done on this machine)
    node tools/seed-demo.mjs
Creates `demo@verkview.eu` (password in the script) with the Rossi/Bianchi/Ferri/Hotel-Aurora
story data + working hours. Needs backend on :3000 and a local Postgres.

## Capture (run all in one go — access tokens live 15 min)
    # backend must run on :3000, frontend: VITE_ENABLE_API=true VITE_API_BASE_URL=http://localhost:3000 npm run dev
    npm install ws   # once
    curl -s -X POST http://localhost:3000/api/auth/login -H "Content-Type: application/json" \
      -d '{"email":"demo@verkview.eu","password":"<see seed script>"}' \
      | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>{const j=JSON.parse(d);require('fs').writeFileSync('tools/tokens.json',JSON.stringify({accessToken:j.accessToken,refreshToken:j.refreshToken}))})"
    node tools/shots.mjs          # full set (add --ai to redo the AI conversation — creates real tasks!)
    node tools/shots.mjs --mobile-only

Then post-process into images/ with sips (sizes and crops documented in the git history
of images/ — board/calendar resized to 1760w, AI panel cropped from the right 780px).
NOTE: shots.mjs reads tokens.json from its own directory.
