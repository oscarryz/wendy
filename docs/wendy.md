---
type: design
generated: { by: "agent:claude-code/opus-5-6", at: 2026-12-29T21:30+01:00 }
verified: { by: "human:oscarryz", at: 2026-12-29T21:30+01:00 }
---

# Wendy design

This explains why Wendy works the way it does, as of version 1.0.1 (December 2026). It was written after the first release, to keep the reasons at hand for whoever changes it next. How to use Wendy, and the exact file format, are in the [README](../README.md).

## Context and scope

Wendy is a photo album that opens straight from a folder on your computer. There is nothing to install, no server and no account.

It grew out of photo pages written by hand in HTML. They looked right, with big titles, large photos and soft page turns, but every new page meant writing code. Wendy keeps that look and takes the code away.

Two kinds of people use it: the one who makes the album, and the family who look at it.

Most of the design follows from what browsers allow a page opened from a folder (`file://`) to do:

- It can't read the files next to it, or load JavaScript modules.
- It can save to a folder only through `showDirectoryPicker`, which Chrome and Edge have, and Firefox and Safari don't.

## Goals

When two goals pull in different directions, the simpler result wins.

1. **Anyone can add a page.** Type a title, drop a photo. No Markdown, layouts or settings to learn.
2. **No lock-in.** Without Wendy, an album is still photos, songs and readable text files.
3. **Sharing is sending a folder.** Zip it, and whoever gets it opens `index.html`.
4. **Looking can't change anything.**
5. **Nothing is lost quietly.** Taking a photo off a page never deletes its file, and a failed save says so.
6. **Words are always readable.** Text never shrinks to fit, and a photo never covers it.

## Non-goals

- **Hosting, accounts or syncing.** An album can be put on a website, but Wendy doesn't do it for you.
- **Layout options.** There are two text sizes, and at most two photos on a page.
- **Sorting photos by date.** The person making the album decides what goes where.
- **Managing files.** Albums are renamed and deleted as folders, outside Wendy.
- **Shrinking photos and videos.** Useful, because a large album is hard to email, but left out for now.
- **Editing on a phone.** Phones are for looking.

## The design

```
   who makes the album                    who looks at it
           |                                     |
       edit.html                             index.html
           |                                     |
           | reads and saves                     | shows
           v                                     v
  +-- the album's folder --------------------------------+
  |                                                      |
  |  albums.md         title, order                      |
  |  Summer/album.md   pages          -->   albums.js    |
  |  Summer/*.mp3      songs         copied by edit.html |
  |  Summer/img/       photos, used by both pages        |
  |                                                      |
  +------------------------------------------------------+
```

### Two pages that share the drawing

`index.html` only shows. `edit.html` shows and edits, and is left out when sharing.

Both draw pages with `assets/js/viewer.js`, so an album looks the same in each. Where editing needs something different, `viewer.js` calls a small function from a list named `hooks`, and `assets/js/editor.js` replaces those functions with its own. Only `edit.html` loads `editor.js`, so the code that changes an album isn't even present while looking.

### Text files, and a copy to show

Every folder is an album. Its pages live in `album.md`, which is the original. `index.html` can't read that file, so `edit.html` also writes all the pages into `albums.js`, a script that `index.html` can load.

The cost is that the two can disagree. After changing `album.md` by hand, or adding a song, `index.html` shows the old version until `edit.html` is opened once. That is the price of letting the family open an album in any browser, with no permission to give.

Wendy understands only the Markdown it needs: a title, paragraphs, quotes, links, photos and page breaks. When a page changes, the whole `album.md` is written again in Wendy's own style. An album that didn't change is left exactly as it was.

### Saving without a Save button

Changes are saved after a short pause in typing, and after every action.

- **Another program changed the same `album.md`:** Wendy asks which version to keep. `albums.md` has no such check, so there the last one to save wins.
- **Saving fails:** a message stays up, and the words stay on the page.
- **Something was removed by mistake:** Undo is offered for a few seconds. There is no longer history; git or a backup can do that better.

### Pages that arrange themselves

There is no layout menu. The page follows from what is on it: words go beside one photo, or above and below it, and two photos sit side by side. A third photo starts a new page. A page that doesn't fit scrolls.

### A copy of Wendy in every album

Each album's folder carries its own `index.html` and `assets`, fonts included, so it opens offline and doesn't depend on Wendy's website or on newer versions.

The cost is that every album is updated separately, by copying the new files over the old ones. For that to be safe, Wendy's files hold nothing that belongs to one album. An album's own look goes in `custom.css`, which updates don't touch.

### Plain files, no tools

Wendy is about 1,300 lines of HTML, CSS and JavaScript, with no libraries and no build step. The files in the project are the ones that run.

## Alternatives considered

- **An online album.** It would open from anywhere, but it needs hosting and passwords, and it lasts only as long as the service does.
- **A local server or an app.** Editing would work with any browser, and `albums.js` wouldn't be needed. But there would be something to install and start before seeing a photo.
- **One page for looking and editing.** The first mockup worked this way. It was one file fewer, but anyone looking could remove a photo by accident.
- **One Wendy for all albums.** It would be updated only once, but a shared folder wouldn't open by itself.
- **Text that shrinks to fit.** No page would scroll, but every page would have a different size, and the longest ones would be the hardest to read.
- **Buttons over the page on a phone.** They were tried at several levels of transparency, and got lost in the words underneath. The arrows now have their own bar, which takes some height from every page.

## Privacy and security

- **Nothing is sent anywhere.** Wendy loads nothing from the internet. The one exception is a photo that someone writes into `album.md` by hand with a web address.
- **An album is a program.** Opening one runs its scripts, like any web page. Open albums only from people you trust.
- **The remembered folder isn't private to Wendy.** `edit.html` remembers the folder so you don't choose it every time. Chrome keeps that in one place for all pages opened from the computer, so another local page could find it. Whether that page could then change files without Chrome asking hasn't been tested.

## Known limits

- **Editing depends on Chrome and Edge.** This is the biggest risk. If they dropped `showDirectoryPicker`, albums would still open and `album.md` could still be changed by hand, but nothing would update `albums.js`.
- **There are no automated tests in the project.**
- **Safari and Firefox haven't been tried.** `index.html` has been tried in Chrome on a computer, and on one Android phone through a web address.
- **HEIC photos,** the usual format on an iPhone, have to be saved as JPEG first.
- **Photos have no descriptions** for people who use a screen reader.
- **This `docs` folder looks like an album.** Opening `edit.html` inside the project itself shows an empty album called "docs". The released `wendy.zip` doesn't include it.
