# Mac distribution status

Writing Software has a local packaging-preparation path. A signed, notarized,
license-reviewed download is not ready. There is no paid Apple Developer
account available for this preparation. Since 2026-12-17 the development Mac
is Apple silicon and builds an Apple silicon (arm64) app (an ad-hoc-signed
trial and a build of commit d500a12b, `docs/agent-work/2026-12-13-0.7.0/notes/T250.md`;
neither has been launched, and both were made before the version number
reached 0.7.0). On 2026-12-27 the owner chose to publish 0.8.0 as an
ad-hoc-signed Apple silicon `.dmg` on GitHub Releases, as 0.7.0 was on
2026-12-20. It is not signed or notarized by Apple: the binary, license,
signing, and install gates below are still open.

On 2026-11-03 the owner chose to publish v0.2.0 as an unsigned, ad-hoc-signed Intel `.dmg` on GitHub Releases (that older release was built on an Intel Mac; it is not a 0.8.0 download). The blockers below still apply to a signed general-user release.

The owner removed signing and downloadable distribution from beta scope on 2026-10-23. The preparation below is retained for possible future use; it is not active beta delivery work. Pushing source changes does not publish an app download.

## Candidate checks

The release verifier checks an app bundle's `com.folio.writing` identity,
version, executable name, single requested architecture, absence of native
smoke-test markers, the bundled fonts' OFL texts (`tinos-OFL-1.1.txt`, `arimo-OFL-1.1.txt`, `cousine-OFL-1.1.txt`), notices, and source manifest. It
requires a clean tracked checkout at the repository root, requires the plain
repo-path-to-SHA-256 map to cover exactly the safe Git-tracked regular files, verifies
those hashes, reports the current Git revision, and checks that `package.json`,
`package-lock.json` (both version fields), `tauri.conf.json`, `Cargo.toml`, and
the application package entry in `Cargo.lock` all match the requested version.
It also requires the executable to be newer
than the captured manifest and byte-compares the bundled notice and required
font license texts with their exact checked-out resource files. Candidate mode always reports
`distribution_ready: false`: structural checks do not establish signing,
notarization, independent review, or legal completeness, even if the current
blocker list is empty. The executable timestamp is a freshness signal only; it
is not cryptographic source-to-binary attestation. The source map and Git
revision establish the reviewed checkout contents, not a cryptographic build
attestation. Run the verifier with the clean checkout of the reviewed commit as
its working directory; it rejects a different working directory, unsafe
tracked names, symlinked tracked paths or ancestors, and tracked changes before
reading tracked source contents. The source-package output directory must be
new or empty. The source archive omits Git metadata, so the verifier cannot be
run from an extracted source archive; use the matching clean Git checkout.
The source tools require Python 3.11 or newer:

```sh
python3 scripts/package-source.py --revision <full-commit-sha> --out <new-output-directory>
npm run tauri build -- --config src-tauri/tauri.release.conf.json
python3 scripts/verify-release.py --app '<candidate.app>' --arch <x86_64 or arm64> --version <the version> --source-manifest '<new-output-directory>/source-manifest.json'
```

Run these from the clean, reviewed revision in that order so the manifest is
captured before the candidate build. On an Apple silicon Mac, build with `APPLE_SIGNING_IDENTITY=- npm run tauri build -- --target aarch64-apple-darwin --bundles app --config src-tauri/tauri.release.conf.json` (without `APPLE_SIGNING_IDENTITY=-` the bundle is only linker-signed and fails `codesign --verify`); the app lands in `src-tauri/target/aarch64-apple-darwin/release/bundle/macos`. The local build uses the host architecture;
the preparation workflow builds each architecture on its matching runner.

The candidate check reports unresolved distribution blockers. A successful
structural check does not clear them. `--require-notarized` adds Developer ID,
Gatekeeper, and stapled-ticket checks and fails while source or notice blockers
remain. Only this strict path can report `distribution_ready: true`, and only
after every signature/notarization check and the exact-candidate independent
review pass. It also requires a sibling `release-review.json` record with
`decision: "approved"`, reviewer and review date, the exact app executable
SHA-256, the exact source-manifest SHA-256, the reported `source_revision`, and an empty
`distribution_blockers` list. This binds the human review to the candidate;
there is no command-line waiver for unresolved findings.

```sh
python3 scripts/verify-release.py --app '<candidate.app>' --arch <x86_64 or arm64> --version <the version> --source-manifest '<new-output-directory>/source-manifest.json' --require-notarized
```

The source packager's `source-manifest.json` maps safe tracked Git blobs from
the exact public revision and can be used by the verifier from the matching
clean Git checkout when every tracked entry is a regular file. `archive-manifest.json` separately hashes the
files actually present in `personal-word-source.tar.gz`. These maps can differ:
the project archive checks paths before reading file contents, excludes
private/generated paths, omits tracked symlinks, and omits tracked documentation
containing personal machine paths. Any such omission is recorded in provenance
and leaves an explicit source-package completeness blocker. A tracked unsafe
path or symlink also prevents the verifier from accepting the checkout. A second
archive includes locally available, version-matched production npm package
trees and the union of normal/build Cargo dependency trees resolved offline for
Intel and Apple silicon. It records package versions, tree hashes, target scope,
cache availability, and blockers. The local npm trees are not verified against
`package-lock.json` integrity values, and Cargo trees are not verified against
`Cargo.lock` checksums or `.cargo-checksum.json`; name/version matching does not
authenticate cached source bytes. These unresolved checks are explicit source
package blockers. The package makes no offline reconstruction claim; no clean
independent reconstruction has been performed. No cache paths or
machine-specific source paths are recorded.

## Current release blockers

- The exact runtime and compiled dependency graph has not been established by
  inspecting the candidate binary. Lockfile/package metadata alone is not
  evidence of actual inclusion or license compliance.
- Cached npm and Cargo dependency source bytes have not been verified against
  their lockfile integrity values/checksums; the source package remains
  provisional until that correspondence is established.
- The cached `option-ext` 0.2.0 and `selectors` 0.38.0 sources declare
  MPL-2.0 but lack standalone license text in the local cache. Their exact
  source notices need resolution.
- Tauri, WebKit, bundled SQLite, target-specific features, and platform
  components still need candidate-specific notice and source review.
- No clean offline source reconstruction has been demonstrated.
- The source archives have not yet been retained and independently reviewed; the
  preparation workflow uploads metadata only and does not publish source archives.
- Apple silicon install and runtime qualification is incomplete: an arm64 app
  builds on the development Mac (arm64 binary, ad-hoc signed with the hardened
  runtime, `codesign --verify --deep --strict` passes), but it has not been
  launched or installed on a clean Mac, and `verify-release.py` has not been run
  on it (it needs a clean checkout of a committed revision). The verifier still
  prints this item as a blocker.
- No Developer ID signature, notarization ticket, or quarantined clean-machine
  install has been produced or checked.

The resource notices currently preserve exact locally sourced license text and
identify these open items. They are not a complete binary notice package. See
[THIRD_PARTY.md](../THIRD_PARTY.md) and the bundled
[`THIRD_PARTY_NOTICES.txt`](../src-tauri/resources/THIRD_PARTY_NOTICES.txt).
