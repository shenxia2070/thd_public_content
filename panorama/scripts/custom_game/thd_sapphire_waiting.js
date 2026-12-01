(function () {
    var panel = $("#SapphireWaiting");
    var list = $("#SapphireWaitingRows");
    var count = $("#SapphireWaitingCount");
    if (!panel || !list || !count) return;

    var rows = {};
    var platformRoster = CustomNetTables.GetTableValue("react_table", "sapphire_waiting");
    var midRoster = CustomNetTables.GetTableValue("react_table", "mid_waiting");

    function update(snapshot) {
        var members = snapshot && snapshot.members || {};
        var ids = Object.keys(members).sort(function (a, b) { return Number(a) - Number(b); });
        panel.SetHasClass("HasRoster", ids.length > 0);

        var connected = 0;
        ids.forEach(function (id) {
            var member = members[id];
            var row = rows[id];
            if (!row) {
                var root = $.CreatePanel("Panel", list, "");
                root.AddClass("SapphireWaitingRow");
                var name = $.CreatePanel("Label", root, "");
                name.AddClass("SapphireWaitingName");
                var state = $.CreatePanel("Label", root, "");
                state.AddClass("SapphireWaitingState");
                row = rows[id] = { root: root, name: name, state: state };
            }

            var ready = Number(member.connected) === 1;
            if (ready) connected++;
            row.name.text = String(member.name || "玩家");
            row.root.SetHasClass("IsConnected", ready);
            row.state.text = ready ? "已就绪" : "未就绪";
        });

        Object.keys(rows).forEach(function (id) {
            if (Object.prototype.hasOwnProperty.call(members, id)) return;
            rows[id].root.DeleteAsync(0);
            delete rows[id];
        });
        count.text = connected + " / " + ids.length;
    }

    function render() {
        var platformMembers = platformRoster && platformRoster.members;
        update(platformMembers && Object.keys(platformMembers).length ? platformRoster : midRoster);
    }

    CustomNetTables.SubscribeNetTableListener("react_table", function (_, key, snapshot) {
        if (key === "sapphire_waiting") platformRoster = snapshot;
        else if (key === "mid_waiting") midRoster = snapshot;
        else return;
        render();
    });
    render();
})();
