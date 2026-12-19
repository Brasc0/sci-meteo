# Librerie di terzi

## three-0.187.0.js
- Contenuto: three.js 0.187.0 (licenza MIT, vedi `LICENSE-three.txt`), solo le parti usate dalla piantina 3D, più `OrbitControls` e `mergeGeometries` dagli esempi ufficiali.
- Pacchetto npm `three@0.187.0`, integrità `sha512-Qiu7R+Cmh8CstZsY1uJOSWnVlfo7ZtNLV7mF8Jltk3LB3AtDu9cRZlcnRKkAk8Y4z6KKw35z7Y7Urd7jWY8etA==` (controllata il 19/12/2026).
- Bundle fatto a mano con esbuild 0.25.12, NON nel workflow:
  `esbuild entry.js --bundle --format=esm --minify --legal-comments=eof --target=es2020 --outfile=three-0.187.0.js`
  dove `entry.js` (copia in questa cartella) riesporta da `three` solo le classi elencate alla fine del file, più `OrbitControls` (`three/examples/jsm/controls/OrbitControls.js`) e `mergeGeometries` (`three/examples/jsm/utils/BufferGeometryUtils.js`).
- SHA-256 del file: vedi sotto (da ricalcolare se si rifà il bundle).
- Controllato: niente `eval` né `new Function`, niente Worker, niente WASM. Funziona con la CSP attuale (`script-src 'self'`).
- SHA-256: `7746dfa9194fafe162ea1008295a91de092404024ccec82ce1af2ed0e804345b`
