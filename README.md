# Radio Dauphine London
Static website, deployed by Vercel from GitHub.

The source styles are `directory.css`, `page-menu.css`, `station.css`, and `contact.css`.
Interaction sources are `page-menu.js`, `contact-config.js`, and `contact.js`.
After editing them, run `node scripts/build-static.mjs` to regenerate the
inline styles and content-fingerprinted CSS/JS bundles, then commit the generated files.
The versioned image files use immutable caching; when replacing one, give it a new
version filename and update its HTML references.
