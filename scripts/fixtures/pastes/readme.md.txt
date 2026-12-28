# tidepool

Keeps a folder of photos in step between a laptop and a box at home. One Go binary, no cloud.

## How it works

1. `tidepool watch` looks at the folder. A new or changed file is hashed (BLAKE3) and cut into chunks of 4 MB.
2. The hash list goes to `tidepoold` on the box, over SSH.
3. `tidepoold` answers with the chunks it does not have.
4. The laptop sends only those.
5. The box writes them to `chunks/` and then the file's list to `index.db` (SQLite). A file counts as stored only when its list is written.

Deleting on the laptop does not delete on the box. The box moves the file's list to `trash` and a nightly job removes it after 30 days.

## Install

    go install tidepool.example/cmd/tidepool@latest
    tidepool init ~/Photos box.local

## Configuration

| key | default | what |
| --- | --- | --- |
| `keep_days` | 30 | how long the trash is kept |
| `limit_kbps` | 0 | 0 is no limit |

## Known problems

- Two laptops writing the same file at once: the last one wins, the other version is lost.
- `index.db` is not backed up by tidepool.
- Files over 50 GB are not tested.
