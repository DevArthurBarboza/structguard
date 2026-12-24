# Beta release process

The proposed first release is structguard@0.1.0-beta.1 (dist-tag beta, never latest). Name lookup returned 404 on 24/12/2026; this is not a reservation or assurance of rights/availability at publish time. Review name/trademark and npm ownership before publishing.

1. Review and merge the release candidate after CI passes. Verify LICENSE, CHANGELOG, README and npm metadata.
2. In a trusted local environment with Node 22+, authenticate to your own npm account using npm login. Check npm whoami. Do not store tokens in source, logs or GitHub repository.
3. npm ci --ignore-scripts; npm test; npm run pack:check.
4. npm pack --dry-run; inspect the contents. npm publish --access public --tag beta with account authentication/2FA as required.
5. Verify npm view structguard@0.1.0-beta.1 version and install in an independent project.
6. Create a matching GitHub tag/release; then configure the npm trusted publisher for the owner DevArthurBarboza, repository structguard, workflow publish.yml. Subsequent beta releases can be manually triggered in Actions with the exact package version from main. Never publish from pull requests.

The publish workflow uses OIDC permissions and is manual only. It requires npm-side trusted-publisher configuration; this is not established automatically by GitHub. No token is checked in. The first publication may require authenticated manual bootstrap.

Official docs: https://docs.npmjs.com/trusted-publishers/ and https://docs.npmjs.com/cli/v11/commands/npm-publish/
