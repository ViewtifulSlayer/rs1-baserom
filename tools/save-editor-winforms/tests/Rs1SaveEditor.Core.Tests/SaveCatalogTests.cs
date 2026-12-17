using Rs1SaveEditor.Core;

namespace Rs1SaveEditor.Core.Tests;

public sealed class SaveCatalogTests
{
    [Fact]
    public void Characters_LoadNamesRolesAndBlankTableSlots()
    {
        Assert.Equal(SaveCatalog.CharacterCount, SaveCatalog.Characters.Count);
        var hawk = SaveCatalog.CharacterFor(3);
        Assert.NotNull(hawk);
        Assert.Equal("0x03", hawk!.Hex);
        Assert.Equal("Hawke", hawk.Name);
        Assert.Equal("protagonist", hawk.Role);
        Assert.False(hawk.Empty);
        Assert.Equal("0x03 - Hawke (protagonist)", SaveCatalog.CharacterLabel(3));

        var blank = SaveCatalog.CharacterFor(0x16);
        Assert.NotNull(blank);
        Assert.Null(blank!.Name);
        Assert.True(blank.Empty);
        Assert.Null(SaveCatalog.CharacterFor(60));
        Assert.Contains("(blank table slot)", SaveCatalog.CharacterLabel(0x16));
        Assert.Equal(60, SaveCatalog.CharacterLabels.Count);
    }

    [Fact]
    public void Items_LoadNamesAndTheEmptyMarker()
    {
        Assert.Equal("Rapier", SaveCatalog.ItemName(0));
        Assert.Equal("Greatbow", SaveCatalog.ItemName(21));
        Assert.Equal("Empty (0xFF)", SaveCatalog.ItemName(255));
        Assert.Equal("0 - Rapier", SaveCatalog.ItemLabel(0));
        Assert.Equal("255 - Empty (0xFF)", SaveCatalog.ItemLabel(255));
        Assert.Equal(256, SaveCatalog.ItemLabels.Count);
    }

    [Fact]
    public void ItemCategories_MatchTheNodeCatalogRanges()
    {
        Assert.Equal(7, SaveCatalog.ItemCategories.Count);
        Assert.Equal("weapons", SaveCatalog.ItemCategories[0].Id);
        Assert.Equal("Weapons & Shields (0-41)", SaveCatalog.ItemCategories[0].Label);
        Assert.Equal("Armor & Accessories (128-176)", SaveCatalog.ItemCategories[1].Label);
        Assert.Equal("Items & Consumables (64-89)", SaveCatalog.ItemCategories[2].Label);
        Assert.Equal("Gems & Key Items (224-239)", SaveCatalog.ItemCategories[3].Label);
        Assert.Equal("Techniques & Enemy Skills (42-63, 90-127)", SaveCatalog.ItemCategories[4].Label);
        Assert.Equal("Locations, Labels & Other (177-223, 240-254)", SaveCatalog.ItemCategories[5].Label);
        Assert.Equal("Empty (255)", SaveCatalog.ItemCategories[6].Label);

        Assert.Equal("weapons", SaveCatalog.ItemCategoryFor(0));
        Assert.Equal("weapons", SaveCatalog.ItemCategoryFor(41));
        Assert.Equal("techniques", SaveCatalog.ItemCategoryFor(42));
        Assert.Equal("techniques", SaveCatalog.ItemCategoryFor(63));
        Assert.Equal("items", SaveCatalog.ItemCategoryFor(64));
        Assert.Equal("items", SaveCatalog.ItemCategoryFor(89));
        Assert.Equal("techniques", SaveCatalog.ItemCategoryFor(90));
        Assert.Equal("techniques", SaveCatalog.ItemCategoryFor(127));
        Assert.Equal("armor", SaveCatalog.ItemCategoryFor(128));
        Assert.Equal("armor", SaveCatalog.ItemCategoryFor(176));
        Assert.Equal("locations", SaveCatalog.ItemCategoryFor(177));
        Assert.Equal("locations", SaveCatalog.ItemCategoryFor(223));
        Assert.Equal("keyItems", SaveCatalog.ItemCategoryFor(224));
        Assert.Equal("keyItems", SaveCatalog.ItemCategoryFor(239));
        Assert.Equal("locations", SaveCatalog.ItemCategoryFor(240));
        Assert.Equal("locations", SaveCatalog.ItemCategoryFor(254));
        Assert.Equal("empty", SaveCatalog.ItemCategoryFor(255));
        Assert.Null(SaveCatalog.ItemCategoryFor(-1));
        Assert.Null(SaveCatalog.ItemCategoryFor(256));
    }

    [Fact]
    public void ItemEntries_ExposeLabelsCategoriesAndSearchText()
    {
        Assert.Equal(256, SaveCatalog.ItemEntries.Count);

        var rapier = SaveCatalog.ItemEntryFor(0);
        Assert.NotNull(rapier);
        Assert.Equal("0 - Rapier", rapier!.Label);
        Assert.Equal("Rapier", rapier.Name);
        Assert.Equal("レイピア", rapier.JapaneseName);
        Assert.Equal("weapons", rapier.Category);
        Assert.Equal("0 rapier レイピア", rapier.SearchText);

        var balm = SaveCatalog.ItemEntryFor(64);
        Assert.NotNull(balm);
        Assert.Equal("64 - Balm", balm!.Label);
        Assert.Equal("Balm", balm.Name);
        Assert.Equal("きずぐすり", balm.JapaneseName);
        Assert.Equal("items", balm.Category);
        Assert.Equal("64 balm きずぐすり", balm.SearchText);

        var empty = SaveCatalog.ItemEntryFor(255);
        Assert.NotNull(empty);
        Assert.Equal("255 - Empty (0xFF)", empty!.Label);
        Assert.Equal("empty", empty.Category);
        Assert.Equal("255", empty.SearchText);

        Assert.Equal(42, SaveCatalog.ItemEntries.Count(entry => entry.Category == "weapons"));
        Assert.Equal(49, SaveCatalog.ItemEntries.Count(entry => entry.Category == "armor"));
        Assert.Equal(26, SaveCatalog.ItemEntries.Count(entry => entry.Category == "items"));
        Assert.Equal(16, SaveCatalog.ItemEntries.Count(entry => entry.Category == "keyItems"));
        Assert.Equal(60, SaveCatalog.ItemEntries.Count(entry => entry.Category == "techniques"));
        Assert.Equal(62, SaveCatalog.ItemEntries.Count(entry => entry.Category == "locations"));
        Assert.Equal(1, SaveCatalog.ItemEntries.Count(entry => entry.Category == "empty"));
        Assert.Null(SaveCatalog.ItemEntryFor(-1));
        Assert.Null(SaveCatalog.ItemEntryFor(256));
    }

    [Fact]
    public void ElementsSpellsAndPairs_UseTheVerifiedNameTableOrder()
    {
        Assert.Equal(10, SaveCatalog.Elements.Count);
        Assert.Equal(8, SaveCatalog.Elements[0].Spells.Count);
        Assert.Equal("Fire", SaveCatalog.MagicPairForColumn(0).FirstElement);
        Assert.Equal("Water", SaveCatalog.MagicPairForColumn(0).SecondElement);
        Assert.Equal("Sorcery", SaveCatalog.MagicPairForColumn(4).FirstElement);
        Assert.Equal("Mirage", SaveCatalog.MagicPairForColumn(4).SecondElement);

        var fire = SaveCatalog.ElementForColumn(0, 0);
        Assert.Equal("Fire", fire.Name);
        Assert.Equal(256, fire.Spells[0].Id);
        Assert.Equal(0, fire.Spells[0].Bit);
        Assert.Equal(1, fire.Spells[0].BitMask);
        Assert.Equal("Hellfire", fire.Spells[0].Name);
        Assert.Equal("Incinerate", fire.Spells[7].Name);
        Assert.Equal(128, fire.Spells[7].BitMask);

        var water = SaveCatalog.ElementForColumn(0, 1);
        Assert.Equal("Water", water.Name);
        Assert.Equal("Healing Water", water.Spells[0].Name);
        Assert.Equal("Maelstrom", water.Spells[7].Name);

        var spirit = SaveCatalog.SpellsForElement(7);
        Assert.Equal("Way of Strength", spirit[0].Name);
        Assert.Equal("Chi Blast", spirit[7].Name);

        var mirage = SaveCatalog.ElementForColumn(4, 1);
        Assert.Equal("Mirage", mirage.Name);
        Assert.Equal(335, mirage.Spells[7].Id);
        Assert.Equal("Phantom Dragon", mirage.Spells[7].Name);
    }

    [Fact]
    public void DecodeName_MatchesKanaKanjiRules()
    {
        Assert.Equal("", SaveCatalog.DecodeName(Array.Empty<byte>()));
        Assert.Equal("", SaveCatalog.DecodeName(new byte[] { 0, 65, 0 }));
        Assert.Equal("しまょアゆ", SaveCatalog.DecodeName(new byte[] { 149, 168, 187, 188, 174, 0, 0, 0 }));
        Assert.Equal("あもをめひ", SaveCatalog.DecodeName(new byte[] { 138, 172, 182, 171, 164, 0, 0, 0 }));
        Assert.Equal("[3F]", SaveCatalog.DecodeName(new byte[] { 0x3F }));
        Assert.Equal("[3F FE]", SaveCatalog.DecodeName(new byte[] { 0x3F, 0xFE }));
        Assert.Equal("[05]", SaveCatalog.DecodeName(new byte[] { 0x05 }));
    }

    [Fact]
    public void RawMetadata_MatchTheNodeAnnotationsData()
    {
        Assert.Equal(7, SaveCatalog.FieldMaps.Count);
        Assert.Equal("Crystal City", SaveCatalog.FieldMapFor(0x0612)!.Name);
        Assert.Equal("field state", SaveCatalog.FieldMapFor(0x0612)!.Qualifier);
        Assert.Null(SaveCatalog.FieldMapFor(0x061A));
        Assert.Equal("0x0000 (unset)", SaveCatalog.FieldMapText(0));
        Assert.Equal("0x0612 [Crystal City (field state)]", SaveCatalog.FieldMapText(0x0612));
        Assert.Equal("0x061A [unverified]", SaveCatalog.FieldMapText(0x061A));
        Assert.Equal("0x0800 [Unused vehicle sentinel (observed at 127,127)]", SaveCatalog.FieldMapText(0x0800));

        Assert.Equal(16, SaveCatalog.RegionUnlockBits.Count);
        Assert.Equal("0x0000 (none)", SaveCatalog.RegionSummary(0));
        Assert.Equal("0x0001 [East Bafal]", SaveCatalog.RegionSummary(0x0001));
        Assert.Equal(
            "0xFB1F [East Bafal, West Bafal, Coral Sea, Walon Isle, Ligau Isle (real), Frontier, Kjaraht, Knights Dominion, Valhalland, Northpoint, North Rosalia, South Rosalia]",
            SaveCatalog.RegionSummary(0xFB1F));

        Assert.Equal(5, SaveCatalog.VehicleNames.Count);
        Assert.Equal("Walk", SaveCatalog.VehicleName(0));
        Assert.Equal("Lady Luck", SaveCatalog.VehicleName(4));
        Assert.Equal("Unknown vehicle 5", SaveCatalog.VehicleName(5));

        Assert.Equal(72, SaveCatalog.AreaNames.Count);
        var isthmus = SaveCatalog.AreaNameFor(0x2E);
        Assert.NotNull(isthmus);
        Assert.Equal("Isthmus", isthmus!.En);
        Assert.Equal("イスマス", isthmus.Jp);
        Assert.Equal("0x2E [Isthmus / イスマス]", SaveCatalog.AreaNameText(0x2E));
        Assert.Equal("0x45 [blank area-name id]", SaveCatalog.AreaNameText(0x45));
        Assert.Equal("0x50 [non-area string id]", SaveCatalog.AreaNameText(0x50));
        Assert.Null(SaveCatalog.AreaNameFor(0x50));

        Assert.Equal("Isthmus / イスマス (0x2E)", SaveCatalog.AreaNameSummaryText(0x2E));
        Assert.Equal("blank save-screen label id 0x45", SaveCatalog.AreaNameSummaryText(0x45));
        Assert.Equal("non-area string id 0x50", SaveCatalog.AreaNameSummaryText(0x50));
        Assert.Equal("Isthmus / イスマス - 0x2E", SaveCatalog.AreaNameOptionText(isthmus));
        Assert.Equal(
            "Display-only save-screen label: Isthmus / イスマス (0x2E). Does not change location.",
            SaveCatalog.AreaNameStatusText(0x2E));
        Assert.Equal(
            "Blank save-screen label id 0x45; the save screen has no name for this id.",
            SaveCatalog.AreaNameStatusText(0x45));
        Assert.Equal(
            "Non-area string id 0x50; shared class or description string (display only).",
            SaveCatalog.AreaNameStatusText(0x50));
        Assert.Equal("Melvir / メルビル - 0x00", SaveCatalog.AreaNameOptionText(SaveCatalog.AreaNames[0]));
        Assert.Equal("Last Dungeon / ラストダンジョン - 0x4E", SaveCatalog.AreaNameOptionText(SaveCatalog.AreaNameFor(0x4E)!));

        Assert.Equal("Empty", SaveCatalog.RawItemName(255));
        Assert.Equal("Rapier", SaveCatalog.RawItemName(0));
    }

    [Fact]
    public void RegionUnlockMetadata_MatchesNodePresetsAndNames()
    {
        Assert.Equal(3, SaveCatalog.RegionUnlockPresets.Count);
        var safe = SaveCatalog.RegionUnlockPresets[0];
        Assert.Equal("safe", safe.Id);
        Assert.Equal("Safe maps", safe.Name);
        Assert.Equal((ushort)0xFB1F, safe.Value);
        Assert.Contains("excluding fake Ligau", safe.Description);
        var all = SaveCatalog.RegionUnlockPresets[1];
        Assert.Equal("all", all.Id);
        Assert.Equal("All maps", all.Name);
        Assert.Equal((ushort)0xFF1F, all.Value);
        var none = SaveCatalog.RegionUnlockPresets[2];
        Assert.Equal("none", none.Id);
        Assert.Equal("None", none.Name);
        Assert.Equal((ushort)0, none.Value);

        Assert.Equal("none", SaveCatalog.RegionUnlockNamesText(0));
        Assert.Equal("East Bafal, West Bafal", SaveCatalog.RegionUnlockNamesText(0x0003));
        Assert.Equal(
            "East Bafal, West Bafal, Coral Sea, Walon Isle, Ligau Isle (real), Frontier, Kjaraht, Knights Dominion, Valhalland, Northpoint, North Rosalia, South Rosalia",
            SaveCatalog.RegionUnlockNamesText(0xFB1F));
        Assert.Contains("Ligau Isle (fake)", SaveCatalog.RegionUnlockNamesText(0xFF1F));
        Assert.DoesNotContain("alias", SaveCatalog.RegionUnlockNamesText(0xFF1F));
    }

    [Fact]
    public void AreaConditionMetadata_MatchesNodeBitsPresetsAndWarnings()
    {
        Assert.Equal(10, SaveCatalog.AreaConditionBytes.Count);
        Assert.Equal(80, SaveCatalog.AreaConditionBytes.Sum(definition => definition.Bits.Count));
        var first = SaveCatalog.AreaConditionBytes[0];
        Assert.Equal(0, first.Index);
        Assert.Equal(0x89F, first.Offset);
        Assert.Equal((ushort)0x109F, first.Wram);
        Assert.Equal("Frontier Locations", first.Name);
        Assert.Equal("4/5", first.Ids);
        var last = SaveCatalog.AreaConditionBytes[9];
        Assert.Equal(9, last.Index);
        Assert.Equal(0x8A8, last.Offset);
        Assert.Equal((ushort)0x10A8, last.Wram);
        Assert.Equal("Ligau Isle Locations", last.Name);
        Assert.Equal("22/23", last.Ids);
        Assert.All(SaveCatalog.AreaConditionBytes, definition => Assert.Equal(8, definition.Bits.Count));

        Assert.Equal("Assassins' Guild", SaveCatalog.AreaConditionBytes[1].Bits[1].Name);
        var empty = SaveCatalog.AreaConditionBytes[1].Bits[3];
        Assert.Equal("(empty)", empty.Name);
        Assert.Equal((byte)0x08, empty.Mask);
        Assert.True(empty.Empty);
        Assert.Equal("(unused)", SaveCatalog.AreaConditionBytes[3].Bits[7].Name);
        Assert.Equal("Steppes of Galessa (South)", SaveCatalog.AreaConditionBytes[4].Bits[0].Name);
        Assert.True(SaveCatalog.AreaConditionBytes[9].Bits[0].Empty);
        Assert.Equal("Plains", SaveCatalog.AreaConditionBytes[9].Bits[7].Name);

        var broken = SaveCatalog.AreaConditionBytes
            .SelectMany(definition => definition.Bits)
            .Where(entry => entry.Broken)
            .ToArray();
        Assert.Equal(3, broken.Length);
        var emptyBits = SaveCatalog.AreaConditionBytes
            .SelectMany(definition => definition.Bits)
            .Where(entry => entry.Empty)
            .ToArray();
        Assert.Equal(15, emptyBits.Length);

        Assert.Empty(SaveCatalog.AreaConditionWarnings(-1, 0xFF));
        Assert.Empty(SaveCatalog.AreaConditionWarnings(10, 0xFF));
        Assert.Empty(SaveCatalog.AreaConditionWarnings(0, 0xFF));
        Assert.Empty(SaveCatalog.AreaConditionWarnings(1, 0x37));
        var doradol = Assert.Single(SaveCatalog.AreaConditionWarnings(1, 0x77));
        Assert.Equal("Doradol", doradol.Name);
        Assert.Equal((byte)0x40, doradol.Mask);
        Assert.Equal("Broken location: dispatches to a script with no destination (black screen/softlock).", doradol.Warning);
        Assert.Empty(SaveCatalog.AreaConditionWarnings(7, 0x1F));
        var ironRock = Assert.Single(SaveCatalog.AreaConditionWarnings(7, 0x3F));
        Assert.Equal("Iron Rock", ironRock.Name);
        Assert.Equal((byte)0x20, ironRock.Mask);
        Assert.Equal("Hidden/unsafe location: entering alone can bug and triggers Barbara's ending.", ironRock.Warning);
        Assert.Empty(SaveCatalog.AreaConditionWarnings(8, 0x6F));
        var kantIsle = Assert.Single(SaveCatalog.AreaConditionWarnings(8, 0xFF));
        Assert.Equal("Kant Isle", kantIsle.Name);
        Assert.Equal((byte)0x10, kantIsle.Mask);
        Assert.Equal("Broken location: dispatches to a screen-off script, not a map load (softlock).", kantIsle.Warning);
        var allWarnings = SaveCatalog.AreaConditionBytes
            .Select(definition => SaveCatalog.AreaConditionWarnings(definition.Index, 0xFF))
            .SelectMany(entries => entries)
            .Select(entry => entry.Name)
            .ToArray();
        Assert.Equal(new[] { "Doradol", "Iron Rock", "Kant Isle" }, allWarnings);

        Assert.Equal(3, SaveCatalog.AreaConditionPresets.Count);
        var safe = SaveCatalog.AreaConditionPresets[0];
        Assert.Equal("safe", safe.Id);
        Assert.Equal("Safe areas", safe.Name);
        Assert.Equal(new byte[] { 0xFF, 0x37, 0xEF, 0x7F, 0x1F, 0xFF, 0x1F, 0x1F, 0x6F, 0xF0 }, safe.Values);
        Assert.Empty(
            safe.Values
                .Select((value, index) => SaveCatalog.AreaConditionWarnings(index, value))
                .SelectMany(entries => entries));
        var all = SaveCatalog.AreaConditionPresets[1];
        Assert.Equal("all", all.Id);
        Assert.Equal("All areas", all.Name);
        Assert.All(all.Values, value => Assert.Equal((byte)0xFF, value));
        var none = SaveCatalog.AreaConditionPresets[2];
        Assert.Equal("none", none.Id);
        Assert.Equal("None", none.Name);
        Assert.All(none.Values, value => Assert.Equal((byte)0, value));
    }
}
