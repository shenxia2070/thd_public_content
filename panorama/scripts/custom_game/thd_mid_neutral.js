(function () {
    "use strict";
    var key = "mid_neutral_" + Game.GetLocalPlayerID();
    var state = {};
    var selection = {};
    var picker = $("#MidNeutralPicker");
    var toggle = $("#MidNeutralToggle");
    toggle.enabled = false;
    var craft = $("#MidNeutralCraft");
    var root = $.GetContextPanel();
    while (root.GetParent()) root = root.GetParent();

    // Only this dynamic Mid HUD owns these changes. Do not remove engine panels.
    function syncShop() {
        var catalog = CustomNetTables.GetTableValue("react_table", "mid_neutral_catalog");
        var grid = root.FindChildTraverse("GridNeutralItems");
        var counter = root.FindChildTraverse("inventory_neutral_craft_holder");
        if (counter) counter.visible = false;
        if (catalog && grid && grid.actuallayoutwidth) {
            grid.FindChildrenWithClassTraverse("NeutralItemsTier").forEach(function (row, i) {
                var tier = catalog[String(i + 1)];
                var list = row.FindChildTraverse("NeutralEnhancementsList");
                if (!tier || !list) return;
                var parent = list.GetParent();
                var id = "MidAffixes" + i;
                var group = parent.FindChild(id);
                list.visible = false;
                if (group) return;
                group = $.CreatePanel("Panel", parent, id);
                group.style.flowChildren = "right-wrap";
                group.style.width = "148px";
                group.style.paddingLeft = "6px";
                var names = Object.keys(tier.enhancements).sort();
                group.style.height = Math.ceil(names.length / 5) * 24 + "px";
                names.forEach(function (name) {
                    var icon = $.CreatePanel("DOTAItemImage", group, "");
                    icon.itemname = name;
                    icon.style.width = "24px";
                    icon.style.height = "24px";
                    icon.SetPanelEvent("onmouseover", function () { $.DispatchEvent("DOTAShowAbilityTooltip", icon, name); });
                    icon.SetPanelEvent("onmouseout", function () { $.DispatchEvent("DOTAHideAbilityTooltip", icon); });
                });
            });
        }
        $.Schedule(0.5, syncShop);
    }

    function updateSelection() {
        craft.enabled = Number(state.available) === 1 && !!selection.artifact && !!selection.enhancement;
    }

    function renderOptions(panel, options, kind) {
        panel.RemoveAndDeleteChildren();
        Object.keys(options || {}).sort(function (a, b) {
            return a === b ? 0 : a === state.previous ? 1 : b === state.previous ? -1 : a < b ? -1 : 1;
        }).forEach(function (name) {
            var button = $.CreatePanel("Button", panel, "");
            button.AddClass("MidNeutralOption");
            var icon = $.CreatePanel("DOTAItemImage", button, "MidOptionImage");
            icon.itemname = name;
            icon.hittest = false;
            if (name === state.previous) {
                var keep = $.CreatePanel("Label", button, "");
                keep.text = "保留";
                keep.AddClass("MidKeep");
                keep.hittest = false;
            }
            button.SetHasClass("Selected", name === selection[kind]);
            button.SetPanelEvent("onactivate", function () {
                selection[kind] = name;
                for (var i = 0; i < panel.GetChildCount(); i++) {
                    var child = panel.GetChild(i);
                    child.SetHasClass("Selected", child === button);
                }
                updateSelection();
            });
            button.SetPanelEvent("onmouseover", function () {
                $.DispatchEvent("DOTAShowAbilityTooltip", button, name);
            });
            button.SetPanelEvent("onmouseout", function () {
                $.DispatchEvent("DOTAHideAbilityTooltip", button);
            });
        });
    }

    function update(current) {
        if (!current || current.balance === undefined) return;
        var ready = Number(current.available) === 1;
        if (!ready || state.crafted !== current.crafted || state.tier !== current.tier) {
            picker.SetHasClass("Open", false);
            selection = {};
        }
        state = current;
        $("#MidNeutralBalance").text = "狂石 " + state.balance + "/" + state.cost +
            (Number(state.available) === 1 ? (state.crafted >= 4 ? "  重铸" : "  打造") : "");
        toggle.enabled = ready;
        toggle.SetHasClass("Ready", ready);
        if (!ready) {
            craft.enabled = false;
            $("#MidNeutralArtifacts").RemoveAndDeleteChildren();
            $("#MidNeutralEnhancements").RemoveAndDeleteChildren();
            return;
        }
        $("#MidNeutralTitle").text = "第 " + state.tier + " 阶中立物品 · 需 " + state.cost + " 狂石";
        $("#MidNeutralMessage").text = state.error || "";
        renderOptions($("#MidNeutralArtifacts"), state.artifacts, "artifact");
        renderOptions($("#MidNeutralEnhancements"), state.enhancements, "enhancement");
        updateSelection();
    }

    toggle.SetPanelEvent("onactivate", function () {
        if (!toggle.enabled) return;
        picker.SetHasClass("Open", !picker.BHasClass("Open"));
    });
    $("#MidNeutralClose").SetPanelEvent("onactivate", function () {
        picker.SetHasClass("Open", false);
    });
    craft.SetPanelEvent("onactivate", function () {
        GameEvents.SendCustomGameEventToServer("thd_mid_neutral_craft", {
            tier: state.tier, balance: state.balance, crafted: state.crafted,
            artifact: selection.artifact, enhancement: selection.enhancement
        });
    });
    CustomNetTables.SubscribeNetTableListener("react_table", function (_table, changed, current) {
        if (changed === key) update(current);
    });
    update(CustomNetTables.GetTableValue("react_table", key));
    syncShop();
}());
