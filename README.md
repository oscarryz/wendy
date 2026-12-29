# wendy

A photo album that lives in a folder. Big titles, big photos, and nothing else. No server, no account, nothing to install.

## Start an album

1. Copy `index.html`, `edit.html` and `assets` into an empty folder.
2. Open `edit.html` in Chrome or Edge, and choose that folder when it asks.
3. Type a name for the first album and press Enter.

## Use it

- **Look:** open `index.html`, in any browser. Nothing can be changed from there.
- **Write:** in `edit.html`, double-click where you want the words.
- **Add photos:** drop them on a page. Drag a photo to the left, middle or right to move it.
- **Add a page:** press **+**, or go to the next page from the last one.
- **Add an album:** press **+** on the cover.
- **Share:** zip the folder, without `edit.html`.
- **Update:** copy `index.html`, `edit.html` and `assets` over the old ones. The photos and pages are not touched.

Changes are saved in the folder as you make them.

## What's in the folder

Every folder is an album, except `assets` and names starting with a dot or an underscore.

- `Summer/album.md`: the pages, in Markdown. `---` starts a new page.
- `Summer/img/`: the photos and videos. Removing a photo from a page leaves its file here.
- `Summer/*.mp3`: the music. Several songs play one after the other.
- `albums.md`: the title shown in the browser tab, and the order of the albums on the cover. Without a title, the folder's name is used.
- `albums.js`: a copy of all the pages, made by `edit.html`. `index.html` shows this copy, because a page opened from a folder can't read the other files.

After changing `album.md` by hand, or adding a song or a folder, open `edit.html` once to update that copy.

## A page

```markdown
# A day at the beach

![right](img/beach.jpg)
```

`left` and `right` put the photo beside the words. `center` puts the title above it and the text below. Two photos on the same line sit side by side. A paragraph inside quotation marks is shown as a quote. Web addresses become links; to show other words, write `[our trip](https://example.com)`.

## License

The code is under the [MIT license](LICENSE). The fonts, Newsreader and Libre Baskerville, are under the SIL Open Font License; their licenses are in `assets/fonts`.
