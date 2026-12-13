"""Writes the Windhawk settings (paste each file into that mod's Advanced > Mod settings)."""
import json, pathlib
R = pathlib.Path(__file__).parent; OUT = R / "windhawk"
BAR = "file:///C:/SakuraNight/taskbar/taskbar-bg.png"
PINK, TEXT, SOFT, LINE, HOVER, SEL = "#FF8CC8", "#FFD6EA", "#C0A6B9", "#66FF8CC8", "#2EFF8CC8", "#4DFF8CC8"
SOLID = "#F2120919"                                                            # menus: readable over anything
def glass(a="C4", blur=22): return f':=<WindhawkBlur BlurAmount="{blur}" TintColor="#{a}0E0618" />'  # the live wallpaper glows through
PANELS = "file:///C:/SakuraNight/windows/panels/"
def art(f, x="Right", y="Center"): return f':=<ImageBrush Stretch="UniformToFill" AlignmentX="{x}" AlignmentY="{y}" ImageSource="{PANELS}{f}" />'
FRAME = [f"BorderBrush={LINE}", "BorderThickness=1", "CornerRadius=12"]
ICONS = "Segoe Fluent Icons"
def save(name, rules, extra=None):
    d = dict(extra or {})
    for k, s in enumerate(d.pop("res", [])): d[f"themeResourceVariables[{k}]"] = s
    for i, (target, styles) in enumerate(rules):
        d[f"controlStyles[{i}].target"] = target
        for k, s in enumerate(styles): d[f"controlStyles[{i}].styles[{k}]"] = s
    (OUT / f"{name}.json").write_text(json.dumps(d, indent=2, ensure_ascii=False), encoding="utf-8"); print(name, len(rules))

IND = "@RunningIndicatorStates > Rectangle#RunningIndicator"
save("1-taskbar-styler", [
    ("Taskbar.TaskbarFrame > Grid#RootGrid > Taskbar.TaskbarBackground > Grid > Rectangle#BackgroundFill", [f'Fill:=<ImageBrush Stretch="UniformToFill" ImageSource="{BAR}" />']),
    ("Taskbar.TaskbarFrame > Grid#RootGrid > Taskbar.TaskbarBackground > Grid > Rectangle#BackgroundStroke", ["Fill=#88FF8CC8"]),
    (f"Grid#IconPanel{IND}, Taskbar.TaskListLabeledButtonPanel{IND}", ["Fill=#99FFB3DA", f"Fill@ActiveRunningIndicator={PINK}", "Width@ActiveRunningIndicator=20"]),
    ("Grid#IconPanel@CommonStates > Border#BackgroundElement, Taskbar.TaskListLabeledButtonPanel@CommonStates > Border#BackgroundElement",
     [f"Background@InactivePointerOver={HOVER}", "Background@ActiveNormal=#26FF8CC8", f"Background@ActivePointerOver={SEL}"]),
    ("Taskbar.TaskListButtonPanel@CommonStates > Grid > Border#BackgroundElement, Taskbar.TaskListButtonPanel@CommonStates > Border#BackgroundElement",
     [f"Background@InactivePointerOver={HOVER}", "Background@ActiveNormal=#26FF8CC8", f"Background@ActivePointerOver={SEL}"]),
    ("TextBlock#TimeInnerTextBlock", [f"Foreground={TEXT}", "FontFamily=Consolas"]),
    ("TextBlock#DateInnerTextBlock", ["Foreground=#F3B6D6", "FontFamily=Consolas"]),
    ("SystemTray.AdaptiveTextBlock#Base > TextBlock#InnerTextBlock", [f"Foreground={TEXT}"]),
    ("TextBlock#BatteryTextBlock", [f"Foreground={TEXT}"]),
    ("SystemTray.OmniButton > Grid@CommonStates > Border#BackgroundBorder", [f"Background@PointerOver={HOVER}", f"Background@Pressed={SEL}"]),
    ("SystemTray.NotifyIconView > Grid#ContainerGrid@ > Border#BackgroundBorder, SystemTray.IconView > Grid#ContainerGrid@ > Border#BackgroundBorder, SystemTray.ChevronIconView > Grid#ContainerGrid@ > Border#BackgroundBorder",
     [f"Background@PointerOver={HOVER}", f"Background@Pressed={SEL}"]),
    ("Border#OverflowFlyoutBackgroundBorder", ["Background" + glass("D0"), *FRAME]),
    ("Grid#ConfirmatorMainGrid", ["Background" + glass("D0"), *FRAME]),                                  # volume / brightness popup
    ("TextBlock#volumeLevelText", [f"Foreground={TEXT}", "FontFamily=Consolas"]),
    ("Windows.UI.Xaml.Shapes.Rectangle#HorizontalTrackRect", ["Fill=#40FF8CC8"]),
    ("Taskbar.TaskbarBackground#HoverFlyoutBackgroundControl > Grid > Rectangle#BackgroundFill", ["Fill=Transparent"]),
    ("Border#HoverFlyoutBackground", ["Background" + glass("D0"), *FRAME]),                              # window previews
    ("MenuFlyoutPresenter", [f"Background={SOLID}", *FRAME]),
    ("ToolTip > ContentPresenter#LayoutRoot", [f"Background={SOLID}", f"Foreground={TEXT}", f"BorderBrush={LINE}"]),
    ("WindowsInternal.ComposableShell.Experiences.Switcher.AltTab > Grid#ModalRootGrid > Border#BackgroundElement", ["Background=Transparent", "BorderBrush=Transparent"]),
    ("WindowsInternal.ComposableShell.Experiences.Switcher.AltTab > Grid#ModalRootGrid > Border#BackgroundElement > WindowsInternal.ComposableShell.Experiences.Switcher.SwitchItemList", ["Background=#E60E0618", *FRAME]),
    ("Border#VirtualDesktopBarBackground", ["Background=#D90E0618", f"BorderBrush={LINE}"]),
    ("WindowsInternal.ComposableShell.Experiences.TextInput.Common.InputSwitcher > ContentControl > ContentPresenter > Grid", [f"Background={SOLID}"]),
    ("Border#SnapPickerBorder", [f"Background={SOLID}", f"BorderBrush={LINE}"]),
    ("Border#SnapBarBorder", [f"Background={SOLID}", f"BorderBrush={LINE}"]),
])
save("2-start-menu-styler", [
    ("Border#AcrylicBorder", ["Background" + glass(), *FRAME]),
    ("Border#AppBorder, Border#AccentAppBorder", ["Background" + glass(), *FRAME]),                      # search panel
    ("Border#AcrylicOverlay", ["Background" + art("start.jpg"), "CornerRadius=12"]),
    ("Border#LayerBorder, Border#AccentLayerBorder", ["Background" + art("start.jpg"), "CornerRadius=12"]),
    ("TextBlock", [f"Foreground={TEXT}"]),
    ("StartMenu.SearchBoxToggleButton > Grid > Border#BorderElement, StartDocked.SearchBoxToggleButton > Grid > Border#BorderElement", ["Background=#D9140B1E", "BorderBrush=#99FF8CC8", "BorderThickness=1", "CornerRadius=8"]),
    ("TextBlock#PlaceholderText", ["Foreground=#B3FFB3DA", "FontFamily=Consolas"]),
    ("Border#ContentBorder@CommonStates > Grid > Border#BackgroundBorder", [f"Background@PointerOver={HOVER}", f"Background@Pressed={SEL}"]),
    ("StartMenu.ExpandedFolderList > Grid > Border, StartMenu.FolderModal > Grid > Border", [f"Background={SOLID}", *FRAME]),
    ("Grid#NavPanePlaceholder", ["Background=#401C0A24"]),
])
save("3-notification-center-styler", [
    ("Grid#ControlCenterRegion", ["Background" + glass(), *FRAME]),
    ("Grid#L1Grid > Border", ["Background" + art("quick.jpg"), "CornerRadius=12,12,0,0"]),
    ("Grid#HorizontalTemplate > Rectangle#HorizontalDecreaseRect", [f"Fill={PINK}"]),
    ("Grid#HorizontalTemplate > Rectangle#HorizontalTrackRect", ["Fill=#59FF8CC8"]),
    ("Grid#FooterGrid", ["Background=#B30E0618"]),
    ("Grid#NotificationCenterGrid", ["Background" + glass(), *FRAME]),
    ("Grid#CalendarCenterGrid", ["Background" + glass(), *FRAME]),
    ("Border#CalendarHeaderMinimizedOverlay", ["Background=Transparent"]),
    ("ScrollViewer#CalendarControlScrollViewer", ["Background" + art("quick.jpg")]),
    ("Grid#FocusGrid", ["Background=Transparent"]),
    ("Border#ItemOpaquePlating", ["Background=#B3140B1E"]),
    ("Border#ToastBackgroundBorder, Border#ToastBackgroundBorder2", ["Background" + glass("D8"), *FRAME]),  # pop-up notifications
    ("Grid#MediaTransportControlsRegion", ["Background" + glass(), *FRAME]),
    ("Border#JumpListRestyledAcrylic", ["Background" + glass("D8"), *FRAME]),
    ("JumpViewUI.JumpListListViewItem > Grid#LayoutRoot@CommonStates > Border#BackgroundBorder, JumpViewUI.SystemItemListViewItem > Grid#LayoutRoot@CommonStates > Border#BackgroundBorder", [f"Background@PointerOver={HOVER}"]),
])
save("4-file-explorer-styler", [
    ("Grid#NavigationBarControlGrid", ["Background" + art("explorer-nav.png", y="Bottom")]),               # two halves of one strip of blossoms
    ("FileExplorerExtensions.CommandBarControl_Wave1 > Grid, Grid#CommandBarControlRootGrid", ["Background" + art("explorer-cmd.png", y="Top")]),
    ("CommandBar#FileExplorerCommandBar", ["Background=Transparent"]),
    ("Grid#HomeViewRootGrid", ["Background" + art("explorer-home.jpg")]),
    ("FileExplorerExtensions.GalleryViewControl#GalleryViewControl > Grid", ["Background" + art("explorer-home.jpg")]),
    ("FileExplorerExtensions.GalleryViewControl#GalleryViewControl > Grid > Grid#GalleryRootGrid", ["Background=Transparent"]),
    ("Grid#DetailsViewControlRootGrid", ["Background" + art("quick.jpg")]),
    ("TabViewItem > Grid#LayoutRoot > Canvas > Microsoft.UI.Xaml.Shapes.Path#SelectedBackgroundPath", ["Fill=#40FF8CC8"]),
    ("Grid#TabContainer > ContentPresenter > StackPanel > TextBlock", [f"Foreground={TEXT}"]),
    ("Border#BottomBorderLine, Border#LeftBottomBorderLine, Border#RightBottomBorderLine", ["Background=#33FF8CC8"]),
    ("FileExplorerExtensions.AddressBarControl > Grid#PART_LayoutRoot", ["Background=#D9140B1E", f"BorderBrush={LINE}", "BorderThickness=1"]),
    ("AutoSuggestBox#FileExplorerSearchBox > Grid#LayoutRoot > TextBox > Grid@CommonStates > Border#BorderElement", ["Background=#D9140B1E", f"BorderBrush={LINE}", f"BorderBrush@Focused={PINK}"]),
    ("AppBarButton > Grid#Root@CommonStates > Border#AppBarButtonInnerBorder", [f"Background@PointerOver={HOVER}", f"Background@Pressed={SEL}"]),
    ("CommandBarOverflowPresenter#SecondaryItemsControl > Grid#LayoutRoot", ["Background=#120919", f"BorderBrush={LINE}"]),
    ("Grid#OuterOverflowContentRootV2", ["Background=#120919"]),
    ("MenuFlyoutPresenter > Border", ["Background=#120919", f"BorderBrush={LINE}"]),
    ("ToolTip", ["Background=#120919", f"Foreground={TEXT}", f"BorderBrush={LINE}"]),
], {"backgroundTranslucentEffect": "micaAlt", "xamlDiagnosticsHandling": "alert"})  # tinted by the (sakura) wallpaper only: never grey from whatever window is behind
NAV = "Microsoft.UI.Xaml.Controls.NavigationView#PermanentNavigationView > Grid#RootGrid"
save("5-settings-styler", [
    ("SystemSettings.View.RootPage > Grid#RootPageGrid", ["Background" + glass("F2")]),
    (NAV, ["Background" + art("settings.jpg")]),                                                          # over the blur, behind everything else
    *[(t, ["Background=Transparent"]) for t in (NAV + " > Grid", "Grid#ContentRoot", "SplitView#RootSplitView > Grid > Grid#ContentRoot > Border > Grid#ContentGrid",
      "Grid#ContentRoot > Border > Grid#ContentGrid > ContentControl#HeaderContent", "Frame#PermanentNavRootFrame", "Grid#PaneRoot", "Grid#AppTitleBar", "Border#AppTitleBarBackground")],
    ("TextBox#CommandSearchTextBox", ["Background=#D9140B1E", f"BorderBrush={LINE}"]),
], {"res": [f"{k}@Dark={v}" for k, v in {                                                                 # one colour for every card, instead of styling some of them
    "CardBackgroundFillColorDefault": "#C7160C21", "CardBackgroundFillColorDefaultBrush": "#C7160C21", "CardBackgroundFillColorSecondary": "#D91F1230", "CardBackgroundFillColorSecondaryBrush": "#D91F1230",
    "CardStrokeColorDefault": "#33FF8CC8", "CardStrokeColorDefaultBrush": "#33FF8CC8", "ControlStrokeColorDefault": "#33FF8CC8",
    "SolidBackgroundFillColorBase": "#00000000", "SolidBackgroundFillColorSecondary": "#00000000", "LayerFillColorDefault": "#00000000", "ApplicationPageBackgroundThemeBrush": "#00000000",
}.items()]})
save("6-taskbar-clock", [], {
    "ShowSeconds": 0, "TimeFormat": "HH':'mm", "DateFormat": "ddd d MMM", "DateLocale": "", "TopLine": "✿ %time%", "BottomLine": "%date%", "MiddleLine": "%weekday%", "TooltipLine": "",
    "WeekdayFormat": "dddd", "TooltipLineMode": "append", "Width": 180, "Height": 60, "MaxWidth": 0, "TextSpacing": 0, "WebContentsUpdateInterval": 10, "DataCollection.UpdateInterval": 1,
    "WebContentsItems[0].Url": "", "TimeStyle.TextColor": TEXT, "TimeStyle.FontFamily": "Consolas", "TimeStyle.FontSize": 13,
    "DateStyle.TextColor": "#F3B6D6", "DateStyle.FontFamily": "Consolas", "DateStyle.FontSize": 11})
# every option must be listed: an option missing from the pasted settings is read as 0 (saturation 0, contrast 0 = a black screen)
save("7-lock-screen-wallpaper", [], {
    "general.videoPath": r"C:\SakuraNight\lockscreen\sakura-lockscreen.mp4", "general.folderOrder": "fixed", "general.fitMode": "cover", "general.audioVolume": 0, "general.speed": 100,
    "colorAdjustments.hue": 0, "colorAdjustments.saturation": 105, "colorAdjustments.brightness": 0, "colorAdjustments.contrast": 100, "colorAdjustments.gamma": 115, "colorAdjustments.dim": 0,
    "performance.width": 1920, "performance.hwDecode": 1,
    "power.paused": 0, "power.idlePauseSeconds": 300, "power.lowBatteryPercent": 0, "power.lowBatteryLevel": "balanced", "power.lowBatteryOnAC": 0,
    "screens.playOnPasswordScreen": 1, "screens.showOnShutdown": 0, "screens.bootMode": "still", "screens.bootStillSeconds": 180,
    "preview.enabled": 0, "preview.hotkey": "", "preview.trayIcon": 0, "preview.alwaysOnTop": 1, "preview.showOverlay": 0, "debugLog": 0})
