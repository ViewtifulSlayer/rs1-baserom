using Rs1SaveEditor.Core;

namespace Rs1SaveEditor.Core.Tests;

public sealed class RawBytesInspectorTests
{
    private static byte[] HawkSlot()
    {
        var bytes = TestSupport.ReadFixture(TestSupport.HawkSrm);
        return bytes.AsSpan(0, SaveLayout.SlotSize).ToArray();
    }

    private static RawAnnotation At(IReadOnlyList<RawAnnotation> annotations, int offset)
    {
        return annotations.Single(annotation => annotation.Offset == offset);
    }

    [Fact]
    public void Annotations_CoverTheWholeSlotContiguously()
    {
        var annotations = SaveRawInspector.Build(HawkSlot());
        var cursor = 0;
        foreach (var annotation in annotations)
        {
            Assert.Equal(cursor, annotation.Offset);
            Assert.True(annotation.Length > 0);
            Assert.False(string.IsNullOrEmpty(annotation.Label));
            cursor += annotation.Length;
        }
        Assert.Equal(SaveLayout.SlotSize, cursor);
    }

    [Fact]
    public void Annotations_MatchFixturePartyTemplateAndGlobalValues()
    {
        var annotations = SaveRawInspector.Build(HawkSlot());

        var name = At(annotations, 0);
        Assert.Equal("Character 1 name codes", name.Label);
        Assert.Equal(8, name.Length);
        Assert.Equal("decoded: しまょアゆ", name.Detail);

        var hawk = At(annotations, 0x08);
        Assert.Equal("Character 1 character ID", hawk.Label);
        Assert.Equal(1, hawk.Length);
        Assert.Equal("0x03 Hawke", hawk.Detail);

        Assert.Equal("Character 1 sex/hand byte", At(annotations, 0x09).Label);
        Assert.Equal("Character 1 status word", At(annotations, 0x0A).Label);
        Assert.Equal("Character 1 HP", At(annotations, 0x0C).Label);
        Assert.Equal("Character 1 max HP", At(annotations, 0x0E).Label);
        Assert.Equal("Character 1 reserved word", At(annotations, 0x10).Label);
        Assert.Equal("Character 1 state gate word", At(annotations, 0x12).Label);
        Assert.StartsWith("Strength ", At(annotations, 0x14).Detail);
        Assert.Equal("Character 1 magic columns (current/max/mask)", At(annotations, 0x1C).Label);
        Assert.Contains("Water ", At(annotations, 0x1C).Detail);
        Assert.Contains("mask 0x07", At(annotations, 0x1C).Detail);
        Assert.Equal("Character 1 armor lead byte", At(annotations, 0x2B).Label);
        Assert.Equal("Character 1 armor pairs (id, auxiliary)", At(annotations, 0x2C).Label);
        Assert.Equal("Character 1 weapon pairs (id, uses)", At(annotations, 0x3A).Label);
        Assert.Equal("Character 1 max WP", At(annotations, 0x4A).Label);
        Assert.Equal("Character 1 WP", At(annotations, 0x4B).Label);

        var templateId = At(annotations, 0x1C8);
        Assert.Equal("Template 1 character ID", templateId.Label);
        Assert.Equal(1, templateId.Length);
        Assert.Equal("0x00 Albert", templateId.Detail);
        var templateMaxHp = At(annotations, 0x1CE);
        Assert.Equal("Template 1 max HP", templateMaxHp.Label);
        Assert.Equal("682", templateMaxHp.Detail);
        Assert.Contains("Strength 32", At(annotations, 0x1D4).Detail);
        Assert.Equal("Template 1 magic columns (current/max/mask)", At(annotations, 0x1DC).Label);
        Assert.Equal("Template 1 armor pairs (id, auxiliary)", At(annotations, 0x1EC).Label);
        Assert.Equal("Template 1 weapon pairs (id, uses)", At(annotations, 0x1FA).Label);
        Assert.Equal("71", At(annotations, 0x20A).Detail);
        Assert.Equal("Template 23 WP", At(annotations, 0x7E3).Label);
        var padding = At(annotations, 0x7E4);
        Assert.Equal("Unused zero padding (0x07E4..0x07FF)", padding.Label);
        Assert.Equal(0x1C, padding.Length);
        Assert.Contains("Span of 28 bytes", padding.Detail);

        var formation = At(annotations, 0x800);
        Assert.Equal("Formation cells (six members)", formation.Label);
        Assert.Equal("0, 1, 3, 6, 7, 5", formation.Detail);
        Assert.Equal("0x061A [unverified]", At(annotations, 0x809).Detail);
        Assert.Equal("Inventory slots 1-8", At(annotations, 0x81D).Label);
        Assert.Equal(
            "0xFB1F [East Bafal, West Bafal, Coral Sea, Walon Isle, Ligau Isle (real), Frontier, Kjaraht, Knights Dominion, Valhalland, Northpoint, North Rosalia, South Rosalia]",
            At(annotations, 0x89D).Detail);
        Assert.Equal("Vehicle record 1", At(annotations, 0x80D).Label);
        Assert.Equal("Walk (0x00)", At(annotations, 0x8FC).Detail);

        var area = At(annotations, 0x9A3);
        Assert.Equal("Save-screen area label id (display only)", area.Label);
        Assert.Equal("0x2E [Isthmus / イスマス]", area.Detail);
        Assert.Equal(1, area.Length);

        var checksum = At(annotations, 0x9FC);
        Assert.Contains("stored 0x133A, computed 0x133A (OK)", checksum.Detail);
        Assert.Equal("CD CD (valid CD CD marker)", At(annotations, 0x9FE).Detail);
    }

    [Fact]
    public void Build_RejectsWrongSlotLength()
    {
        var bytes = new byte[10];
        Assert.Throws<SaveEditorException>(() => SaveRawInspector.Build(bytes));
    }

    [Fact]
    public void Build_HandlesEmptyAndInvalidMarkersWithoutThrowing()
    {
        var bytes = new byte[SaveLayout.SlotSize];
        bytes[SaveLayout.ChecksumOffset] = 1;
        var annotations = SaveRawInspector.Build(bytes);
        Assert.Equal(SaveLayout.SlotSize, annotations.Sum(annotation => annotation.Length));
        Assert.Equal("(blank name bytes)", At(annotations, 0).Detail);
        Assert.Equal("0x0000 (unset)", At(annotations, 0x809).Detail);
        Assert.Equal("0x0000 (none)", At(annotations, 0x89D).Detail);
        Assert.StartsWith("slot 1: 0 Rapier x0", At(annotations, 0x81D).Detail);
        Assert.Equal("0x00 [Melvir / メルビル]", At(annotations, 0x9A3).Detail);
        Assert.Contains("(MISMATCH; fixed on save)", At(annotations, 0x9FC).Detail);
        Assert.Equal("00 00 (missing CD CD marker)", At(annotations, 0x9FE).Detail);
    }
}
