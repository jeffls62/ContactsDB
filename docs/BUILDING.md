# Building and installing Contacts on your own computer

Contacts is built on the computer that will run it, with one script, or on GitHub with the
"Build installers" Action (started by hand only, never on push). Both publish to the releases page.

**Automatic updates.** `-Publish` puts the installer on the public releases page,
[jeffls62/ContactsDB](https://github.com/jeffls62/ContactsDB/releases) (installers only,
no data; the code repository stays private). Every installed Contacts checks that page when it starts and
twice a day, downloads a new version in the background and installs it on the next restart. Settings →
Updates shows the version, has Check Now, and can turn this off. The releases repository must stay
**public**, and must have at least one file (a README) before the first publish.

Installing a new version never touches the data (in the folder chosen on first start; Settings → Move Database moves it). Contacts makes a backup
every time it starts.

---

## First time on a Windows PC

| Step | Action | Result |
|---|---|---|
| 1 | Open **PowerShell** and run `winget install Git.Git` | Git is installed |
| 2 | Download the **Node.js 22** Windows installer (`.msi`) from https://nodejs.org/en/download (choose version 22 at the top) and run it | Node.js is installed |
| 3 | Close PowerShell, open a new PowerShell window, run `node -v` | It shows a version starting with `v22` |
| 4 | Go to the folder where you keep projects (e.g. `cd $HOME\Documents`) and run `git clone https://github.com/jeffls62/ContactsDB.git` | A `ContactsDB` folder appears. The first time, Git asks you to sign in to GitHub (the repository is private) |
| 5 | Run `winget install GitHub.cli`, open a new PowerShell window, run `gh auth login` and choose GitHub.com, then sign in through the browser | GitHub's command-line tool can put installers on the Releases page |
| 6 | Continue with "Each new version" below | |

## Each new version (Windows)

| Step | Action | Result |
|---|---|---|
| 1 | Close Contacts if it is open | |
| 2 | In PowerShell: `cd $HOME\Documents\ContactsDB` | |
| 3 | Run `powershell -ExecutionPolicy Bypass -File scripts\install\install-windows.ps1 -Publish` | The script gets the latest code from GitHub, builds `Contacts-Setup-<version>.exe` (the first time takes a few minutes and downloads a few hundred MB), publishes it on the releases page (every installed copy then updates itself), and runs it |
| 4 | In the installer, click through (no administrator rights needed) | Contacts is in the Start menu and on the desktop |
| 5 | First start only: choose where to keep the data (**Choose a Folder…**, any drive, or the suggested Documents\Contacts), then choose how to start: **Import from Excel or CSV…** (pick your file and match its columns), **Try It with Sample Data**, or **Start with an Empty List** | Your contacts are loaded (an import report is saved in the data folder), or the empty list opens |

Other ways to run step 3:

| To… | Command |
|---|---|
| Build and install without publishing | leave off `-Publish` |
| Build and publish without installing on this PC | add `-BuildOnly` as well |
| Publish an installer already built (step 3 ran without `-Publish`) | `powershell -ExecutionPolicy Bypass -File scripts\install\install-windows.ps1 -PublishOnly` |

A version can be published only once. If the release already has that version's installer, the script
stops: set a new version first (see "Making a new version").

## Linux (CachyOS, Fedora, Debian/Ubuntu)

| Step | Action | Result |
|---|---|---|
| 1 | Install Git and Node.js 22: CachyOS `sudo pacman -S git nodejs-lts-jod npm libarchive`; Fedora `sudo dnf install git nodejs22 nodejs22-npm rpm-build` | `node -v` shows `v22…` |
| 2 | `git clone https://github.com/jeffls62/ContactsDB.git` (first time only) | A `ContactsDB` folder |
| 3 | `cd ContactsDB` then `bash scripts/install/install-linux.sh --publish` | Builds the right package for the computer (Arch package, `.rpm` or `.deb`), adds it to the GitHub release, and installs it (asks for your password). Needs `gh auth login` once; leave off `--publish` to skip the release |

Options for both scripts: `--no-pull` / `-NoPull` builds what is in the folder now without getting
the latest code; `--build-only` / `-BuildOnly` builds but does not install.

---

## Making a new version

| Step | Action | Result |
|---|---|---|
| 1 | Change `"version"` in `package.json` (e.g. `0.1.0` → `0.2.0`), or ask Claude to | The new version number shows in Help → About after installing |
| 2 | Commit and push to `main` | Nothing is built on GitHub |
| 3 | On one computer, run the script with `-Publish` ("Each new version" above) | The new version is on the releases page; other installed copies update themselves (no need to build on each PC) |

## Problems

| Problem | Fix |
|---|---|
| "This is Node.js 26" (or any version above 24), or "Could not find any Visual Studio installation" | Uninstall the newer Node (Settings → Apps → Node.js → Uninstall), install the Node.js 22 `.msi`, open a new PowerShell window, run `Remove-Item -Recurse -Force node_modules` in `ContactsDB`, then run the script again |
| "Windows protected your PC" when the installer starts | Click **More info → Run anyway** (the installer is not signed) |
| "Please close Contacts first" | Close Contacts, then press Enter |
| "gh" is missing, or not signed in | Do step 5 of "First time on a Windows PC", then run the script with `-PublishOnly` |
| "The release already has Contacts-Setup-<version>.exe" | That version is already published. Set a new version, push, and build again |
| "Repository is empty" when publishing | The releases repository has no files yet: on GitHub, open jeffls62/ContactsDB → Add file → Create new file, name it `README.md`, commit, then run the script with `-PublishOnly` |
| Settings → Updates says "Could not check" | No internet, or the releases repository is private (it must be public), or nothing is published yet |
| `git pull` refuses ("local changes") | You changed files in the folder. Run `git status` to see them; `git checkout -- .` throws the changes away |
