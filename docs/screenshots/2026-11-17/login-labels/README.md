# Genuine login/setup label interaction

Before screenshots use unmodified `9800872d5781d8da51f56ad53c18b04829b661ad` in a separate worktree; after screenshots use the implemented candidate. Both click the visible caption after moving focus away, so original autofocus cannot create a false pass. Appearance is deliberately unchanged; the visible focus ring reflects the actual improved interaction, not a redesign.

- 1440: [Before label click](1440-before-label-click.jpg), [After label click](1440-after-label-click.jpg).
- 1366: [Password caption focuses input](1366-password-label-focus.jpg).
- 375: [Before](375-before-label-click.jpg), [After](375-after-label-click.jpg), [First-run confirmation label focus](375-setup-after.jpg).

All screenshots are real native Chromium pages; JPEG conversion only, no crop/resize/generation. Original PNG hashes and actual axe incomplete targets in results.json. No credentials entered at screenshot time. Test-only accounts/databases are synthetic and isolated; each is deleted by fixture teardown.

Native fullCI378 and baseline6/candidate6 browser checks pass. Tests include actual keyboard login, all four setup label clicks, existing mismatch alert preventing account creation, and corrected setup on fresh throwaway SQLite. No real account was configured. This is not full screen-reader or product accessibility certification. Hosted CI/dev promotion is not claimed. Dot-native execution; no extra Work/Codex task or credits purchase.
