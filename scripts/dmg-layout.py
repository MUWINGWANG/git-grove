"""Create Finder metadata offline, including both legacy and modern background references."""
import sys
import struct
from pathlib import Path

from ds_store import DSStore
from mac_alias import Alias, Bookmark
from mac_alias.bookmark import Data, URL, kBookmarkVolumePath, kBookmarkVolumeURL, kBookmarkVolumeProperties

mode, root, volume = sys.argv[1:]
root = Path(root)
store = root / ".DS_Store"
image = root / ".background" / "guide.tiff"
positions = {"Git Grove.app": (150, 180), "Applications": (470, 180)}
bounds = "{{160, 130}, {620, 412}}"
mount = "/Volumes/" + volume

if mode == "write":
    alias = Alias.for_file(str(image))
    bookmark = Bookmark.for_file(str(image))
    # The build mounts in a private temporary directory. Never ship that path.
    alias.volume.posix_path = mount.encode()
    bookmark[kBookmarkVolumePath] = mount
    bookmark[kBookmarkVolumeURL] = URL(Path(mount).as_uri() + "/")
    # Match Foundation's read-only disk image flags. The default encodes the
    # system startup volume, which makes Finder resolve the picture on /.
    bookmark[kBookmarkVolumeProperties] = Data(struct.pack("<QQQ", 0x100000269, 0x1000013ef, 0x1000013ef))
    with DSStore.open(str(store), "w+") as db:
        view = db["."]
        view["vSrn"] = ("long", 1)
        view["icvl"] = ("type", b"icnv")
        view["bwsp"] = dict(WindowBounds=bounds, ShowStatusBar=False, ShowToolbar=False,
                            ShowPathbar=False, ShowSidebar=False, ContainerShowSidebar=False,
                            PreviewPaneVisibility=False, ShowTabView=False, SidebarWidth=0)
        view["icvp"] = dict(viewOptionsVersion=1, backgroundType=2,
                            backgroundColorRed=1.0, backgroundColorGreen=1.0, backgroundColorBlue=1.0,
                            backgroundImageAlias=alias.to_bytes(), arrangeBy="none",
                            gridOffsetX=0.0, gridOffsetY=0.0, gridSpacing=100.0,
                            showIconPreview=True, showItemInfo=False, labelOnBottom=True,
                            iconSize=112.0, textSize=13.0, scrollPositionX=0.0, scrollPositionY=0.0)
        view["pBBk"] = bookmark
        for name, position in positions.items():
            db[name]["Iloc"] = position
elif mode == "verify":
    if not image.is_file() or b"/Users/" in store.read_bytes():
        raise ValueError("Missing guide or nonportable Finder metadata")
    with DSStore.open(str(store), "r") as db:
        view = db["."]
        options = view["icvp"]
        if (view["bwsp"]["WindowBounds"] != bounds or options["backgroundType"] != 2
                or view["pBBk"][kBookmarkVolumePath] != mount
                or Alias.from_bytes(options["backgroundImageAlias"]).target.posix_path != "/.background/guide.tiff"
                or any(tuple(db[k]["Iloc"]) != v for k, v in positions.items())):
            raise ValueError("Incorrect Finder layout")
else:
    raise ValueError(mode)
