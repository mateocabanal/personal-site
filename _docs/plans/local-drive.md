# Browser-local drive implementation plan

Mount a text-only, localStorage-backed /local in the virtual terminal. Published
files stay read-only; existing Writer download projects remain unchanged.
Use versioned JSON, a 2 MiB conservative cap, validated paths and atomic single-key
writes. Import merges without overwriting different files. Failed writes must
leave the previous drive intact.

1. Test persistence, mkdir/list/move, namespace boundaries, import and quota
   failure in tests/local-drive.test.ts; implement shell/local-drive.ts.
2. Extend shell/filesystem.ts, site-shell.ts and shell/base.ts for the mount,
   completions, mkdir/mv and drive backup commands. Test virtual path resolution.
3. Mount Writer buffers from /local only. Track each buffer's saved content
   and reject overwriting a draft changed in another tab. Autosave and flush
   when leaving. Keep ordinary Writer downloads independent.
4. Run the project suite, production build and test the terminal → Writer →
   reload → resume path in a fresh browser profile.

## P2P and deployment
- Pass a /local filename as the optional second argument to p2p send or
  receive. No positional retains the current picker/download behavior.
- Use the existing authenticated, consent-gated protocol. Receive must
  refuse overwrite, bad UTF-8, NUL and oversized data, keeping a manual
  download option if local save fails.
- Exercise the drive adapter on both ends of the tested transfer and try the
  actual terminal in two isolated browser contexts. Deploy only this change
  through the existing Pages workflow; verify the exact deployed commit.
