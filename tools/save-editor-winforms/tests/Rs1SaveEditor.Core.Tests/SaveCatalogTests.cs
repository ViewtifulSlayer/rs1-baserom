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
        Assert.Equal("Hawk", hawk.Name);
        Assert.Equal("protagonist", hawk.Role);
        Assert.False(hawk.Empty);
        Assert.Equal("0x03 - Hawk (protagonist)", SaveCatalog.CharacterLabel(3));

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
}
