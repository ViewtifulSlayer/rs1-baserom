using System.Text.Json;
using Rs1SaveEditor.Core;

namespace Rs1SaveEditor.Core.Tests;

public sealed class SaveFormatTests
{
    [Fact]
    public void RealFixtures_ParseAndRoundTripByteForByte()
    {
        Assert.True(Directory.Exists(TestSupport.ArtifactsDir), $"Artifacts directory not found at {TestSupport.ArtifactsDir}");
        var files = Directory.EnumerateFiles(TestSupport.ArtifactsDir, "*.srm", SearchOption.AllDirectories)
            .OrderBy(path => path, StringComparer.Ordinal)
            .ToArray();
        Assert.True(files.Length >= 2, "expected JP and EN .srm fixtures under work/artifacts/");

        var checkedSlots = 0;
        foreach (var file in files)
        {
            var bytes = File.ReadAllBytes(file);
            var parsed = SaveFormat.ParseSaveFile(bytes);
            Assert.Equal(SaveLayout.SlotCount, parsed.Slots.Length);
            foreach (var slot in parsed.Slots)
            {
                if (!slot.Active)
                {
                    Assert.Null(slot.Model);
                    continue;
                }
                checkedSlots += 1;
                Assert.True(slot.MarkerOk);
                Assert.True(slot.Checksum.Ok, $"{file} slot {slot.Index} checksum");
                var start = (slot.Index - 1) * SaveLayout.SlotSize;
                var original = bytes.AsSpan(start, SaveLayout.SlotSize).ToArray();
                var encoded = SaveFormat.EncodeSlot(original, slot.Model);
                TestSupport.AssertBytesEqual(original, encoded, $"{file} slot {slot.Index} round trip");
            }
        }
        Assert.True(checkedSlots >= 5, "expected several active slots across fixtures");
    }

    [Fact]
    public void ParsedValues_MatchKnownJpAndEnFixtureData()
    {
        var hawkBytes = TestSupport.ReadFixture(TestSupport.HawkSrm);
        var hawk = SaveFormat.ParseSaveFile(hawkBytes);
        var hawkSlot = hawk.Slots[0];
        Assert.True(hawkSlot.Active);
        var hawkModel = hawkSlot.Model!;
        Assert.Equal(5294, hawkModel.World.Gold);
        Assert.Equal(3356, hawkModel.World.EventRank);
        Assert.Equal(1, hawkModel.World.Jewels);
        Assert.Equal(0x061A, hawkModel.World.MapWord);
        Assert.Equal(SaveLayout.SlotSize * 2, hawkSlot.RawHex.Length);
        Assert.Equal(Convert.ToHexString(hawkBytes.AsSpan(0, SaveLayout.SlotSize)), hawkSlot.RawHex);
        Assert.Equal(new byte[] { 0, 1, 3, 6, 7, 5 }, hawkModel.World.Formation);
        Assert.Equal(6, hawkModel.World.PartyCount);
        Assert.Equal(new byte[] { 3, 11, 7, 5, 4, 6 }, hawkModel.Party.Select(member => member.CharacterId).ToArray());
        Assert.Equal(0, hawkModel.World.CurrentVehicle);
        Assert.Equal(0, hawkModel.World.VehicleCompanion);
        Assert.Equal(0, hawkModel.World.MessageSpeed);
        Assert.Equal(0x2E, hawkModel.World.AreaNameId);
        Assert.Equal(0x0600, hawkModel.World.PreviousMapWord);
        Assert.Equal(63, hawkModel.World.PreviousCoordX);
        Assert.Equal(97, hawkModel.World.PreviousCoordY);
        Assert.Equal(0x06E5, hawkModel.World.VehicleRecords[2].MapWord);
        Assert.Equal(50, hawkModel.World.VehicleRecords[2].CoordX);
        Assert.Equal(89, hawkModel.World.VehicleRecords[2].CoordY);
        Assert.Equal(0x0800, hawkModel.World.VehicleRecords[3].MapWord);
        Assert.Equal(127, hawkModel.World.VehicleRecords[3].CoordX);
        Assert.Equal(127, hawkModel.World.VehicleRecords[3].CoordY);
        Assert.Equal(0, hawkModel.Party[0].SexHand);
        Assert.Equal(0, hawkModel.Party[0].StatusWord);
        Assert.Equal(255, hawkModel.Inventory[0].Id);
        Assert.Contains(hawkModel.Inventory, item => item.Id == 21);
        Assert.Equal(999, hawkModel.Party[0].Hp);
        Assert.Equal(999, hawkModel.Party[0].MaxHp);
        Assert.Equal(SaveLayout.TemplateCount, hawkModel.Templates.Length);
        Assert.Equal(
            Enumerable.Range(0, SaveLayout.TemplateCount).Select(index => (byte)index).ToArray(),
            hawkModel.Templates.Select(template => template.CharacterId).ToArray());
        Assert.Equal(50, hawkModel.Templates[0].Hp);
        Assert.Equal(682, hawkModel.Templates[0].MaxHp);
        Assert.Equal(new byte[] { 32, 42, 46, 36, 47, 46, 47, 41 }, hawkModel.Templates[0].Stats);
        Assert.Equal(99, hawkModel.Templates[0].Magic[2].Max);
        Assert.Equal(22, hawkModel.Templates[22].CharacterId);

        var jp = SaveFormat.ParseSaveFile(TestSupport.ReadFixture(TestSupport.JpSrm));
        Assert.True(jp.Slots[0].Active);
        Assert.Equal(10, jp.Slots[0].Model!.World.Gold);
        Assert.Equal(1, jp.Slots[0].Model!.World.PartyCount);
        Assert.Equal(4, jp.Slots[0].Model!.Party[0].CharacterId);
        Assert.Equal(1, jp.Slots[0].Model!.World.CurrentVehicle);
        Assert.Equal(1, jp.Slots[0].Model!.World.VehicleCompanion);
        Assert.Equal(8, jp.Slots[0].Model!.World.MessageSpeed);
        Assert.Equal(0x2B, jp.Slots[0].Model!.World.AreaNameId);
        Assert.Equal(0x80, jp.Slots[0].Model!.Party[0].SexHand);
        Assert.Equal(50, jp.Slots[0].Model!.Templates[0].Hp);
        Assert.Equal(56, jp.Slots[0].Model!.Templates[0].MaxHp);
        Assert.Equal(new byte[] { 4, 5, 4, 4, 5, 5, 5, 4 }, jp.Slots[0].Model!.Templates[0].Stats);
        Assert.Equal(6, jp.Slots[0].Model!.Templates[0].Magic[2].Max);
        Assert.Equal(64, jp.Slots[0].Model!.Inventory[0].Id);
        Assert.Equal(3, jp.Slots[0].Model!.Inventory[0].Qty);
        Assert.False(jp.Slots[1].Active);
        Assert.False(jp.Slots[2].Active);
        Assert.Null(jp.Slots[1].Model);
        Assert.Null(jp.Slots[2].Model);
    }

    [Fact]
    public void ChecksumIs16BitLittleEndianWordSum_AndRepairsOnEncode()
    {
        var model = TestSupport.LoadHawkSlot(out var original, out _);
        var expected = TestSupport.ReadU16(original, SaveLayout.ChecksumOffset);
        Assert.Equal(expected, SaveFormat.ChecksumSlot(original));
        var info = SaveFormat.ChecksumInfo(original);
        Assert.True(info.Ok);
        Assert.Equal(expected, info.Stored);
        Assert.Equal(expected, info.Computed);
        Assert.True(SaveFormat.SlotMarkerOk(original));
        Assert.Equal(0xCD, original[SaveLayout.MarkerOffset]);
        Assert.Equal(0xCD, original[SaveLayout.MarkerOffset + 1]);

        var damaged = original.ToArray();
        damaged[0x0C] ^= 0x01;
        var damagedInfo = SaveFormat.ChecksumInfo(damaged);
        Assert.False(damagedInfo.Ok);
        Assert.NotEqual(damagedInfo.Stored, damagedInfo.Computed);
        var reparsed = SaveFormat.ParseSlot(damaged, 1);
        Assert.True(reparsed.Active);
        Assert.False(reparsed.Checksum.Ok);
        var repaired = SaveFormat.EncodeSlot(damaged, model);
        Assert.True(SaveFormat.ChecksumInfo(repaired).Ok);
        var baseline = SaveFormat.EncodeSlot(original, SaveFormat.ParseSlot(original, 1).Model);
        TestSupport.AssertBytesEqual(baseline, repaired);
    }

    [Fact]
    public void EncodeSlot_WritesEditedFieldsAtPackedOffsets_AndPreservesUnmodelledBytes()
    {
        var model = TestSupport.LoadHawkSlot(out var original, out _);
        var member = model.Party[0];
        member.Name = new byte[] { 65, 66, 67, 68, 69, 0, 0, 0 };
        member.CharacterId = 5;
        member.SexHand = 0x80;
        member.StatusWord = 0x1234;
        member.Hp = 1234;
        member.MaxHp = 4321;
        member.ReservedWord = 0x5678;
        member.StateGate = 0x9ABC;
        member.Stats = new byte[] { 11, 22, 33, 44, 55, 66, 77, 88 };
        member.Armor = new byte[] { 1, 2, 3, 4, 5, 6, 7 };
        member.ArmorLead = 0x22;
        member.ArmorAux = new byte[] { 9, 8, 7, 6, 5, 4, 3 };
        member.Weapons[0] = new WeaponSlot { Id = 4, Uses = 9 };
        member.Weapons[7] = new WeaponSlot { Id = 42, Uses = 200 };
        member.MaxWp = 111;
        member.Wp = 78;
        member.Magic[0] = new MagicColumn { Stored = 1, Current = 42, Max = 7, Mask = 0xFF };
        member.Magic[4] = new MagicColumn { Stored = 0, Current = 12, Max = 34, Mask = 56 };

        const int inventoryIndex = 61;
        model.Inventory[inventoryIndex] = new InventoryItem { Id = 64, Qty = 99 };

        var world = model.World;
        world.Formation = new byte[] { 8, 7, 6, 5, 4, 3 };
        world.PartyCount = 4;
        world.Gold = 54321;
        world.Jewels = 12;
        world.MapWord = 0x0762;
        world.CoordX = 120;
        world.CoordY = 45;
        world.VehicleRecords = new[]
        {
            new VehicleRecord { MapWord = 0x0612, CoordX = 10, CoordY = 20 },
            new VehicleRecord { MapWord = 0, CoordX = 0, CoordY = 0 },
            new VehicleRecord { MapWord = 0x0762, CoordX = 30, CoordY = 40 },
            new VehicleRecord { MapWord = 0x08FE, CoordX = 0x38, CoordY = 0x40 }
        };
        world.VehicleCompanion = 2;
        world.CurrentVehicle = 3;
        world.RegionUnlocked = 0xABCD;
        world.AreaConditions = new byte[] { 0xFF, 0x37, 0xEF, 0x7F, 0x1F, 0xFF, 0x1F, 0x1F, 0x6F, 0xF0 };
        world.PreviousMapWord = 0x0762;
        world.PreviousCoordX = 11;
        world.PreviousCoordY = 22;
        world.MessageSpeed = 9;
        world.AreaNameId = 0x29;
        world.EventRank = 0x1234;
        world.Facing = 2;
        world.Speed = 9;

        var encoded = SaveFormat.EncodeSlot(original, model);
        Assert.Equal(SaveLayout.SlotSize, encoded.Length);
        Assert.Equal(0xCD, encoded[SaveLayout.MarkerOffset]);
        Assert.Equal(0xCD, encoded[SaveLayout.MarkerOffset + 1]);
        Assert.True(SaveFormat.ChecksumInfo(encoded).Ok);
        Assert.Equal(TestSupport.ReadU16(encoded, SaveLayout.ChecksumOffset), SaveFormat.ChecksumSlot(encoded));

        const int baseOffset = 0;
        Assert.Equal(member.Name, encoded.AsSpan(baseOffset, 8).ToArray());
        Assert.Equal(5, encoded[baseOffset + 0x08]);
        Assert.Equal(0x80, encoded[baseOffset + 0x09]);
        Assert.Equal(0x1234, TestSupport.ReadU16(encoded, baseOffset + 0x0A));
        Assert.Equal(1234, TestSupport.ReadU16(encoded, baseOffset + 0x0C));
        Assert.Equal(4321, TestSupport.ReadU16(encoded, baseOffset + 0x0E));
        Assert.Equal(0x5678, TestSupport.ReadU16(encoded, baseOffset + 0x10));
        Assert.Equal(0x9ABC, TestSupport.ReadU16(encoded, baseOffset + 0x12));
        Assert.Equal(0x22, encoded[baseOffset + 0x2B]);
        for (var index = 0; index < 7; index += 1)
        {
            Assert.Equal(member.ArmorAux[index], encoded[baseOffset + 0x2D + index * 2]);
        }
        for (var index = 0; index < 8; index += 1)
        {
            Assert.Equal(member.Stats[index], encoded[baseOffset + 0x14 + index]);
        }
        for (var index = 0; index < SaveLayout.ArmorCount; index += 1)
        {
            Assert.Equal(member.Armor[index], encoded[baseOffset + SaveLayout.ArmorOffsets[index]]);
            Assert.Equal(member.ArmorAux[index], encoded[baseOffset + SaveLayout.ArmorOffsets[index] + 1]);
        }
        Assert.Equal(4, encoded[baseOffset + SaveLayout.WeaponOffset]);
        Assert.Equal(9, encoded[baseOffset + SaveLayout.WeaponOffset + 1]);
        Assert.Equal(42, encoded[baseOffset + SaveLayout.WeaponOffset + 14]);
        Assert.Equal(200, encoded[baseOffset + SaveLayout.WeaponOffset + 15]);
        Assert.Equal(111, encoded[baseOffset + 0x4A]);
        Assert.Equal(78, encoded[baseOffset + 0x4B]);
        for (var column = 0; column < SaveLayout.MagicColumnCount; column += 1)
        {
            var magic = member.Magic[column];
            Assert.Equal(
                magic.Stored != 0 ? (byte)(0x80 | magic.Current) : (byte)magic.Current,
                encoded[baseOffset + SaveLayout.MagicOffset + column]);
            Assert.Equal(magic.Max, encoded[baseOffset + SaveLayout.MagicOffset + SaveLayout.MagicColumnStride + column]);
            Assert.Equal(magic.Mask, encoded[baseOffset + SaveLayout.MagicOffset + SaveLayout.MagicColumnStride * 2 + column]);
        }
        Assert.Equal(64, encoded[SaveLayout.InventoryOffset + inventoryIndex * 2]);
        Assert.Equal(99, encoded[SaveLayout.InventoryOffset + inventoryIndex * 2 + 1]);
        Assert.Equal(world.Formation, encoded.AsSpan(SaveLayout.FormationOffset, SaveLayout.FormationCount).ToArray());
        Assert.Equal(4, encoded[SaveLayout.PartyCountOffset]);
        Assert.Equal(54321, TestSupport.ReadU16(encoded, 0x806));
        Assert.Equal(12, encoded[0x808]);
        Assert.Equal(0x62, encoded[0x809]);
        Assert.Equal(0x07, encoded[0x80A]);
        Assert.Equal(0x0762, TestSupport.ReadU16(encoded, 0x809));
        Assert.Equal(120, encoded[0x80B]);
        Assert.Equal(45, encoded[0x80C]);
        for (var index = 0; index < SaveLayout.VehicleRecordCount; index += 1)
        {
            var record = world.VehicleRecords[index];
            var recordBase = SaveLayout.VehicleRecordsOffset + index * 4;
            Assert.Equal(record.MapWord, TestSupport.ReadU16(encoded, recordBase));
            Assert.Equal(record.CoordX, encoded[recordBase + 2]);
            Assert.Equal(record.CoordY, encoded[recordBase + 3]);
        }
        Assert.Equal(2, encoded[SaveLayout.VehicleCompanionOffset]);
        Assert.Equal(3, encoded[SaveLayout.CurrentVehicleOffset]);
        Assert.Equal(0xABCD, TestSupport.ReadU16(encoded, 0x89D));
        for (var index = 0; index < SaveLayout.AreaConditionCount; index += 1)
        {
            Assert.Equal(world.AreaConditions[index], encoded[SaveLayout.AreaConditionOffset + index]);
        }
        Assert.Equal(0x0762, TestSupport.ReadU16(encoded, 0x91D));
        Assert.Equal(11, encoded[0x91F]);
        Assert.Equal(22, encoded[0x920]);
        Assert.Equal((byte)((original[0x922] & 0xF0) | 9), encoded[0x922]);
        Assert.Equal(0x29, encoded[SaveLayout.AreaNameOffset]);
        Assert.Equal(0x1234, TestSupport.ReadU16(encoded, 0x925));
        Assert.Equal((byte)((original[0x9A0] & 0xC0) | (2 << 4) | 9), encoded[0x9A0]);
        foreach (var offset in new[] { 0x899, 0x921, 0x923, 0x924, 0x9A1 })
        {
            Assert.Equal(original[offset], encoded[offset]);
        }
    }

    [Fact]
    public void EncodeSlotAndParseSaveFile_RejectInvalidModelsAndInputs()
    {
        var model = TestSupport.LoadHawkSlot(out var original, out _);
        var badCases = new (string Name, Action<SlotModel> Mutate)[]
        {
            ("party character ID", m => m.Party[0].CharacterId = 60),
            ("template character ID", m => m.Templates[0].CharacterId = 60),
            ("party array", m => m.Party = new PartyMember[5]),
            ("template array", m => m.Templates = new MemberBody[22]),
            ("inventory array", m => m.Inventory = new InventoryItem[61]),
            ("party name array", m => m.Party[0].Name = new byte[7]),
            ("stats array", m => m.Party[0].Stats = new byte[7]),
            ("armor array", m => m.Party[0].Armor = new byte[6]),
            ("armor aux array", m => m.Party[0].ArmorAux = new byte[6]),
            ("weapons array", m => m.Party[0].Weapons = new WeaponSlot[7]),
            ("magic array", m => m.Party[0].Magic = new MagicColumn[4]),
            ("magic stored", m => m.Party[0].Magic[0].Stored = 2),
            ("magic current", m => m.Party[0].Magic[0].Current = 128),
            ("formation cell", m => m.World.Formation[0] = 16),
            ("formation array", m => m.World.Formation = new byte[5]),
            ("active party count", m => m.World.PartyCount = 7),
            ("map word unset", m => m.World.MapWord = 0),
            ("map word low", m => m.World.MapWord = 0x04FF),
            ("map word high", m => m.World.MapWord = 0x0900),
            ("vehicle records", m => m.World.VehicleRecords = new VehicleRecord[3]),
            ("vehicle map word", m => m.World.VehicleRecords[0].MapWord = 0x04FF),
            ("current vehicle", m => m.World.CurrentVehicle = 5),
            ("previous map word", m => m.World.PreviousMapWord = 0x0900),
            ("message speed", m => m.World.MessageSpeed = 16),
            ("facing", m => m.World.Facing = 4),
            ("speed", m => m.World.Speed = 16),
            ("area conditions", m => m.World.AreaConditions = new byte[9]),
            ("inventory item null", m => m.Inventory[0] = null!),
            ("party member null", m => m.Party[0] = null!),
            ("world null", m => m.World = null!)
        };
        foreach (var (name, mutate) in badCases)
        {
            var candidate = TestSupport.CloneModel(model);
            mutate(candidate);
            var exception = Assert.Throws<SaveEditorException>(() => SaveFormat.EncodeSlot(original, candidate));
            Assert.Equal(SaveErrorCode.Validation, exception.Code);
            Assert.Contains("must be", exception.Message);
            _ = name;
        }
        Assert.Throws<SaveEditorException>(() => SaveFormat.EncodeSlot(original, null));
        Assert.Throws<SaveEditorException>(() => SaveFormat.EncodeSlot(new byte[10], model));
        var empty = new byte[SaveLayout.SlotSize];
        var emptyError = Assert.Throws<SaveEditorException>(() => SaveFormat.EncodeSlot(empty, model));
        Assert.Contains("marker", emptyError.Message, StringComparison.OrdinalIgnoreCase);
        var shortFileError = Assert.Throws<SaveEditorException>(() => SaveFormat.ParseSaveFile(new byte[SaveLayout.MinFileSize - 1]));
        Assert.Contains("at least", shortFileError.Message);
        Assert.Throws<SaveEditorException>(() => SaveFormat.ParseSaveFile(null));
        var parsedEmpty = SaveFormat.ParseSlot(empty, 2);
        Assert.False(parsedEmpty.Active);
        Assert.False(parsedEmpty.MarkerOk);
        Assert.Null(parsedEmpty.Model);
    }

    [Fact]
    public void TemplateBodies_AreModeledEncodedAtBodyOffsets_AndReparse()
    {
        Assert.Equal(0x1C8, SaveLayout.TemplateOffset);
        Assert.Equal(0x44, SaveLayout.TemplateBodySize);
        Assert.Equal(23, SaveLayout.TemplateCount);
        Assert.Equal(0x7E4, SaveLayout.TemplatePaddingOffset);
        var model = TestSupport.LoadHawkSlot(out var original, out _);
        const int templateIndex = 3;
        var bodyBase = SaveLayout.TemplateOffset + templateIndex * SaveLayout.TemplateBodySize;
        var template = model.Templates[templateIndex];
        template.CharacterId = 9;
        template.SexHand = 0x80;
        template.StatusWord = 0x1234;
        template.Hp = 321;
        template.MaxHp = 654;
        template.ReservedWord = 0x1111;
        template.StateGate = 0x2222;
        template.Stats = new byte[] { 1, 2, 3, 4, 5, 6, 7, 8 };
        template.Magic[0] = new MagicColumn { Stored = 1, Current = 42, Max = 15, Mask = 0xFF };
        template.Magic[4] = new MagicColumn { Stored = 0, Current = 12, Max = 34, Mask = 0x56 };
        template.ArmorLead = 0x22;
        template.Armor = new byte[] { 10, 20, 30, 40, 50, 60, 70 };
        template.ArmorAux = new byte[] { 1, 2, 3, 4, 5, 6, 7 };
        template.Weapons[0] = new WeaponSlot { Id = 12, Uses = 34 };
        template.Weapons[7] = new WeaponSlot { Id = 56, Uses = 78 };
        template.MaxWp = 77;
        template.Wp = 66;

        var encoded = SaveFormat.EncodeSlot(original, model);
        Assert.Equal(9, encoded[bodyBase + 0x00]);
        Assert.Equal(0x80, encoded[bodyBase + 0x01]);
        Assert.Equal(0x1234, TestSupport.ReadU16(encoded, bodyBase + 0x02));
        Assert.Equal(321, TestSupport.ReadU16(encoded, bodyBase + 0x04));
        Assert.Equal(654, TestSupport.ReadU16(encoded, bodyBase + 0x06));
        Assert.Equal(0x1111, TestSupport.ReadU16(encoded, bodyBase + 0x08));
        Assert.Equal(0x2222, TestSupport.ReadU16(encoded, bodyBase + 0x0A));
        for (var index = 0; index < 8; index += 1)
        {
            Assert.Equal(template.Stats[index], encoded[bodyBase + 0x0C + index]);
        }
        Assert.Equal(0x80 | 42, encoded[bodyBase + 0x14]);
        Assert.Equal(15, encoded[bodyBase + 0x19]);
        Assert.Equal(0xFF, encoded[bodyBase + 0x1E]);
        Assert.Equal(12, encoded[bodyBase + 0x14 + 4]);
        Assert.Equal(34, encoded[bodyBase + 0x19 + 4]);
        Assert.Equal(0x56, encoded[bodyBase + 0x1E + 4]);
        Assert.Equal(0x22, encoded[bodyBase + 0x23]);
        for (var index = 0; index < 7; index += 1)
        {
            Assert.Equal(template.Armor[index], encoded[bodyBase + 0x24 + index * 2]);
            Assert.Equal(template.ArmorAux[index], encoded[bodyBase + 0x25 + index * 2]);
        }
        Assert.Equal(12, encoded[bodyBase + 0x32]);
        Assert.Equal(34, encoded[bodyBase + 0x33]);
        Assert.Equal(56, encoded[bodyBase + 0x32 + 14]);
        Assert.Equal(78, encoded[bodyBase + 0x33 + 14]);
        Assert.Equal(77, encoded[bodyBase + 0x42]);
        Assert.Equal(66, encoded[bodyBase + 0x43]);

        var reparsed = SaveFormat.ParseSlot(encoded, 1).Model!;
        var reparsedTemplate = reparsed.Templates[templateIndex];
        Assert.Equal(9, reparsedTemplate.CharacterId);
        Assert.Equal(321, reparsedTemplate.Hp);
        Assert.Equal(654, reparsedTemplate.MaxHp);
        Assert.Equal(0xFF, reparsedTemplate.Magic[0].Mask);
        Assert.Equal(1, reparsedTemplate.Magic[0].Stored);
        Assert.Equal(42, reparsedTemplate.Magic[0].Current);
        Assert.Equal(15, reparsedTemplate.Magic[0].Max);
        Assert.Equal(template.Armor, reparsedTemplate.Armor);
        Assert.Equal(template.ArmorAux, reparsedTemplate.ArmorAux);
        Assert.Equal(56, reparsedTemplate.Weapons[7].Id);
        Assert.Equal(78, reparsedTemplate.Weapons[7].Uses);
        Assert.Equal(JsonSerializer.Serialize(model.Templates[2]), JsonSerializer.Serialize(reparsed.Templates[2]));
        Assert.Equal(JsonSerializer.Serialize(model.Templates[4]), JsonSerializer.Serialize(reparsed.Templates[4]));
    }

    [Fact]
    public void CopyTemplateBodyToPartyMember_CopiesBodyAndPreservesNameFormationAndCount()
    {
        var model = TestSupport.LoadHawkSlot(out var original, out _);
        var targetName = model.Party[1].Name.ToArray();
        var formation = model.World.Formation.ToArray();
        var partyCount = model.World.PartyCount;
        var source = model.Templates[10];
        var sourceJson = JsonSerializer.Serialize(source);
        Assert.Equal(10, source.CharacterId);

        var returned = SaveFormat.CopyTemplateBodyToPartyMember(model, 10, 1);

        Assert.Same(model, returned);
        Assert.Equal(targetName, model.Party[1].Name);
        Assert.Equal(formation, model.World.Formation);
        Assert.Equal(partyCount, model.World.PartyCount);
        Assert.Equal(sourceJson, JsonSerializer.Serialize(source));
        Assert.Equal(source.CharacterId, model.Party[1].CharacterId);
        Assert.Equal(source.SexHand, model.Party[1].SexHand);
        Assert.Equal(source.StatusWord, model.Party[1].StatusWord);
        Assert.Equal(source.Hp, model.Party[1].Hp);
        Assert.Equal(source.MaxHp, model.Party[1].MaxHp);
        Assert.Equal(source.Wp, model.Party[1].Wp);
        Assert.Equal(source.MaxWp, model.Party[1].MaxWp);
        Assert.Equal(source.ReservedWord, model.Party[1].ReservedWord);
        Assert.Equal(source.StateGate, model.Party[1].StateGate);
        Assert.Equal(source.Stats, model.Party[1].Stats);
        Assert.Equal(source.Armor, model.Party[1].Armor);
        Assert.Equal(source.ArmorLead, model.Party[1].ArmorLead);
        Assert.Equal(source.ArmorAux, model.Party[1].ArmorAux);
        Assert.Equal(source.Weapons.Length, model.Party[1].Weapons.Length);
        for (var index = 0; index < source.Weapons.Length; index += 1)
        {
            Assert.Equal(source.Weapons[index].Id, model.Party[1].Weapons[index].Id);
            Assert.Equal(source.Weapons[index].Uses, model.Party[1].Weapons[index].Uses);
        }
        Assert.Equal(source.Magic.Length, model.Party[1].Magic.Length);
        for (var index = 0; index < source.Magic.Length; index += 1)
        {
            Assert.Equal(source.Magic[index].Stored, model.Party[1].Magic[index].Stored);
            Assert.Equal(source.Magic[index].Current, model.Party[1].Magic[index].Current);
            Assert.Equal(source.Magic[index].Max, model.Party[1].Magic[index].Max);
            Assert.Equal(source.Magic[index].Mask, model.Party[1].Magic[index].Mask);
        }

        // Copied arrays and objects must not alias the source template.
        var sourceStats = source.Stats.ToArray();
        var sourceUses = source.Weapons[0].Uses;
        var sourceMask = source.Magic[0].Mask;
        model.Party[1].Stats[0] ^= 0xFF;
        model.Party[1].Weapons[0].Uses ^= 0xFF;
        model.Party[1].Magic[0].Mask ^= 0xFF;
        Assert.Equal(sourceStats, source.Stats);
        Assert.Equal(sourceUses, source.Weapons[0].Uses);
        Assert.Equal(sourceMask, source.Magic[0].Mask);

        SaveFormat.CopyTemplateBodyToPartyMember(model, 10, 1);
        var encoded = SaveFormat.EncodeSlot(original, model);
        var reparsed = SaveFormat.ParseSlot(encoded, 1);
        Assert.True(reparsed.Checksum.Ok);
        Assert.Equal(JsonSerializer.Serialize(model.Party[1]), JsonSerializer.Serialize(reparsed.Model!.Party[1]));
        Assert.Equal(sourceJson, JsonSerializer.Serialize(reparsed.Model!.Templates[10]));
        TestSupport.AssertBytesEqual(targetName, reparsed.Model!.Party[1].Name);

        Assert.Throws<SaveEditorException>(() => SaveFormat.CopyTemplateBodyToPartyMember(TestSupport.CloneModel(model), 23, 1));
        Assert.Throws<SaveEditorException>(() => SaveFormat.CopyTemplateBodyToPartyMember(TestSupport.CloneModel(model), -1, 1));
        Assert.Throws<SaveEditorException>(() => SaveFormat.CopyTemplateBodyToPartyMember(TestSupport.CloneModel(model), 10, 6));
        Assert.Throws<SaveEditorException>(() => SaveFormat.CopyTemplateBodyToPartyMember(TestSupport.CloneModel(model), 10, -1));
        Assert.Throws<SaveEditorException>(() => SaveFormat.CopyTemplateBodyToPartyMember(null, 0, 0));
        var badModel = TestSupport.CloneModel(model);
        badModel.Templates = new MemberBody[22];
        Assert.Throws<SaveEditorException>(() => SaveFormat.CopyTemplateBodyToPartyMember(badModel, 0, 1));
    }

    [Fact]
    public void ReplaceSlot_OnlyChangesTargetSlot_AndPreservesTrailingBytes()
    {
        var bytes = TestSupport.ReadFixture(TestSupport.HawkSrm);
        var parsed = SaveFormat.ParseSaveFile(bytes);
        var model = TestSupport.CloneModel(parsed.Slots[1].Model!);
        model.World.Gold = 4321;
        var withExtra = bytes.Concat(new byte[] { 0xAA, 0xBB, 0xCC, 0xDD }).ToArray();

        var updated = SaveFormat.ReplaceSlot(withExtra, 2, model);
        Assert.Equal(withExtra.Length, updated.Length);
        TestSupport.AssertBytesEqual(
            withExtra.AsSpan(bytes.Length).ToArray(),
            updated.AsSpan(bytes.Length).ToArray(),
            "trailing bytes must be preserved");
        for (var slotIndex = 1; slotIndex <= SaveLayout.SlotCount; slotIndex += 1)
        {
            var start = (slotIndex - 1) * SaveLayout.SlotSize;
            var before = withExtra.AsSpan(start, SaveLayout.SlotSize).ToArray();
            var after = updated.AsSpan(start, SaveLayout.SlotSize).ToArray();
            if (slotIndex == 2)
            {
                Assert.False(before.AsSpan().SequenceEqual(after), "target slot should change");
                Assert.True(SaveFormat.ChecksumInfo(after).Ok);
                Assert.Equal(4321, SaveFormat.ParseSlot(after, 2).Model!.World.Gold);
            }
            else
            {
                TestSupport.AssertBytesEqual(before, after, $"slot {slotIndex} must be untouched");
            }
        }
        Assert.Throws<SaveEditorException>(() => SaveFormat.ReplaceSlot(withExtra, 0, model));
        Assert.Throws<SaveEditorException>(() => SaveFormat.ReplaceSlot(withExtra, 4, model));
        Assert.Throws<SaveEditorException>(() => SaveFormat.ReplaceSlot(new byte[10], 1, model));
    }

    [Fact]
    public void ConstantsCoverPackedLayout()
    {
        Assert.Equal(0x4C, SaveLayout.RecordSize);
        Assert.Equal(62, SaveLayout.InventorySlots);
        Assert.Equal(0x898, SaveLayout.InventoryOffset + SaveLayout.InventorySlots * 2 - 1);
        Assert.Equal(SaveLayout.SlotSize, SaveLayout.ChecksumEnd + 4);
    }
}
