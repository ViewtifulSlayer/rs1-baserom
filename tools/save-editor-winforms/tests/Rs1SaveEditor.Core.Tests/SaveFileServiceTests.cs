using Rs1SaveEditor.Core;

namespace Rs1SaveEditor.Core.Tests;

public sealed class SaveFileServiceTests
{
    [Fact]
    public void OpenSaveFile_ParsesEnAndJpFixtures_AndValidatesPaths()
    {
        var service = new SaveFileService();
        var hawk = service.OpenSaveFile(TestSupport.HawkSrm);
        Assert.Equal(Path.GetFullPath(TestSupport.HawkSrm), hawk.Path);
        Assert.Equal(8192, hawk.Size);
        Assert.Equal(64, hawk.Hash.Length);
        Assert.Equal(3, hawk.SaveFile.Slots.Length);
        Assert.All(hawk.SaveFile.Slots, slot => Assert.True(slot.Active));
        Assert.Equal(5294, hawk.SaveFile.Slots[0].Model!.World.Gold);
        Assert.Equal(0x061A, hawk.SaveFile.Slots[0].Model!.World.MapWord);
        Assert.Equal(3, hawk.SaveFile.Slots[0].Model!.Party[0].CharacterId);

        var jp = service.OpenSaveFile(TestSupport.JpSrm);
        Assert.Equal(new[] { true, false, false }, jp.SaveFile.Slots.Select(slot => slot.Active).ToArray());
        Assert.Equal(64, jp.SaveFile.Slots[0].Model!.Inventory[0].Id);
        Assert.Null(jp.SaveFile.Slots[1].Model);

        var relative = service.OpenSaveFile(Path.Combine("en-saves", "hawk-complete.srm"), TestSupport.ArtifactsDir);
        Assert.Equal(Path.GetFullPath(TestSupport.HawkSrm), relative.Path);

        var badExtension = Assert.Throws<SaveEditorException>(() => service.OpenSaveFile("not-a-save.txt"));
        Assert.Equal(SaveErrorCode.Validation, badExtension.Code);
        Assert.Contains(".srm", badExtension.Message);

        var missing = Assert.Throws<SaveEditorException>(() => service.OpenSaveFile(Path.Combine(TestSupport.ArtifactsDir, "missing.srm")));
        Assert.Equal(SaveErrorCode.NotFound, missing.Code);
        Assert.Contains("not found", missing.Message, StringComparison.OrdinalIgnoreCase);

        using var temp = new TempDirectory();
        var shortPath = Path.Combine(temp.Path, "short.srm");
        File.WriteAllBytes(shortPath, new byte[10]);
        var shortFile = Assert.Throws<SaveEditorException>(() => service.OpenSaveFile(shortPath));
        Assert.Equal(SaveErrorCode.Validation, shortFile.Code);
        Assert.Contains("at least", shortFile.Message);

        var directoryPath = Path.Combine(temp.Path, "folder.srm");
        Directory.CreateDirectory(directoryPath);
        var directory = Assert.Throws<SaveEditorException>(() => service.OpenSaveFile(directoryPath));
        Assert.Equal(SaveErrorCode.Validation, directory.Code);
        Assert.Contains("regular file", directory.Message, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void SaveSlotFile_WritesSelectedSlot_RecalculatesChecksum_AndCreatesBackups()
    {
        using var temp = new TempDirectory();
        var savePath = Path.Combine(temp.Path, "test.srm");
        File.Copy(TestSupport.HawkSrm, savePath);
        var originalBytes = File.ReadAllBytes(savePath);
        var service = new SaveFileService();
        var opened = service.OpenSaveFile(savePath);
        var model = TestSupport.CloneModel(opened.SaveFile.Slots[0].Model!);

        model.World.Gold = 1234;
        model.World.Jewels = 7;
        model.World.MapWord = 0x0612;
        model.World.RegionUnlocked = 0x1234;
        model.World.AreaConditions[1] = 0x2A;
        model.World.PartyCount = 4;
        model.World.CurrentVehicle = 3;
        model.World.VehicleCompanion = 3;
        model.World.VehicleRecords[0] = new VehicleRecord { MapWord = 0x0612, CoordX = 12, CoordY = 34 };
        model.World.PreviousMapWord = 0x0762;
        model.World.PreviousCoordX = 56;
        model.World.PreviousCoordY = 78;
        model.World.MessageSpeed = 9;
        model.Party[0].CharacterId = 0;
        model.Party[0].SexHand = 0x80;
        model.Party[0].StatusWord = 0x1234;
        model.Party[0].ReservedWord = 0x5678;
        model.Party[0].StateGate = 0x9ABC;
        model.Party[0].ArmorLead = 0x22;
        model.Party[0].ArmorAux[0] = 9;
        model.Party[0].Hp = 777;
        model.Party[0].Stats[0] = 88;
        model.Party[0].Magic[0] = new MagicColumn { Stored = 1, Current = 42, Max = 15, Mask = 0xFF };
        model.Party[2].CharacterId = model.Party[0].CharacterId;
        model.Party[2].Hp = model.Party[0].Hp;
        model.Inventory[0] = new InventoryItem { Id = 64, Qty = 9 };

        var saved = service.SaveSlotFile(savePath, opened.Hash, 1, model);
        Assert.Equal(savePath, saved.Path);
        Assert.Equal(1, saved.SlotNumber);
        Assert.NotEqual(opened.Hash, saved.Hash);
        Assert.Equal(opened.Size, saved.Size);
        Assert.True(saved.ChecksumAfter.Ok);
        Assert.Equal(saved.ChecksumAfter.Computed, saved.ChecksumAfter.Stored);
        Assert.Equal($"{savePath}.bak", saved.BackupPath);
        Assert.Equal(3, saved.SaveFile.Slots.Length);

        var savedBytes = File.ReadAllBytes(savePath);
        Assert.Equal(originalBytes.Length, savedBytes.Length);
        TestSupport.AssertBytesEqual(originalBytes, File.ReadAllBytes(saved.BackupPath));
        Assert.NotEqual(Convert.ToHexString(originalBytes), Convert.ToHexString(savedBytes));

        var reparsed = SaveFormat.ParseSaveFile(savedBytes);
        var savedModel = reparsed.Slots[0].Model!;
        Assert.Equal(1234, savedModel.World.Gold);
        Assert.Equal(7, savedModel.World.Jewels);
        Assert.Equal(0x0612, savedModel.World.MapWord);
        Assert.Equal(0x1234, savedModel.World.RegionUnlocked);
        Assert.Equal(0x2A, savedModel.World.AreaConditions[1]);
        Assert.Equal(4, savedModel.World.PartyCount);
        Assert.Equal(3, savedModel.World.CurrentVehicle);
        Assert.Equal(3, savedModel.World.VehicleCompanion);
        Assert.Equal(0x0612, savedModel.World.VehicleRecords[0].MapWord);
        Assert.Equal(12, savedModel.World.VehicleRecords[0].CoordX);
        Assert.Equal(34, savedModel.World.VehicleRecords[0].CoordY);
        Assert.Equal(0x0762, savedModel.World.PreviousMapWord);
        Assert.Equal(56, savedModel.World.PreviousCoordX);
        Assert.Equal(78, savedModel.World.PreviousCoordY);
        Assert.Equal(9, savedModel.World.MessageSpeed);
        Assert.Equal(0, savedModel.Party[0].CharacterId);
        Assert.Equal(0x80, savedModel.Party[0].SexHand);
        Assert.Equal(0x1234, savedModel.Party[0].StatusWord);
        Assert.Equal(0x5678, savedModel.Party[0].ReservedWord);
        Assert.Equal(0x9ABC, savedModel.Party[0].StateGate);
        Assert.Equal(0x22, savedModel.Party[0].ArmorLead);
        Assert.Equal(9, savedModel.Party[0].ArmorAux[0]);
        Assert.Equal(777, savedModel.Party[0].Hp);
        Assert.Equal(88, savedModel.Party[0].Stats[0]);
        Assert.Equal(1, savedModel.Party[0].Magic[0].Stored);
        Assert.Equal(42, savedModel.Party[0].Magic[0].Current);
        Assert.Equal(15, savedModel.Party[0].Magic[0].Max);
        Assert.Equal(0xFF, savedModel.Party[0].Magic[0].Mask);
        Assert.Equal(0, savedModel.Party[2].CharacterId);
        Assert.Equal(777, savedModel.Party[2].Hp);
        Assert.Equal(64, savedModel.Inventory[0].Id);
        Assert.Equal(9, savedModel.Inventory[0].Qty);
        Assert.True(reparsed.Slots[0].Checksum.Ok);
        for (var slotIndex = 1; slotIndex < SaveLayout.SlotCount; slotIndex += 1)
        {
            var start = slotIndex * SaveLayout.SlotSize;
            TestSupport.AssertBytesEqual(
                originalBytes.AsSpan(start, SaveLayout.SlotSize).ToArray(),
                savedBytes.AsSpan(start, SaveLayout.SlotSize).ToArray(),
                $"slot {slotIndex + 1} must be untouched");
        }

        var staleModel = TestSupport.CloneModel(saved.SaveFile.Slots[0].Model!);
        staleModel.World.Gold = 5555;
        var stale = Assert.Throws<SaveEditorException>(() => service.SaveSlotFile(savePath, opened.Hash, 1, staleModel));
        Assert.Equal(SaveErrorCode.Conflict, stale.Code);
        Assert.Contains("changed on disk", stale.Message, StringComparison.OrdinalIgnoreCase);
        TestSupport.AssertBytesEqual(savedBytes, File.ReadAllBytes(savePath));
        Assert.False(File.Exists($"{savePath}.bak.1"));

        var secondModel = TestSupport.CloneModel(saved.SaveFile.Slots[0].Model!);
        secondModel.World.Gold = 4321;
        var second = service.SaveSlotFile(savePath, saved.Hash, 1, secondModel);
        Assert.Equal($"{savePath}.bak.1", second.BackupPath);
        Assert.True(second.ChecksumAfter.Ok);
        TestSupport.AssertBytesEqual(originalBytes, File.ReadAllBytes($"{savePath}.bak"));
        TestSupport.AssertBytesEqual(savedBytes, File.ReadAllBytes($"{savePath}.bak.1"));
        Assert.Equal(4321, SaveFormat.ParseSaveFile(File.ReadAllBytes(savePath)).Slots[0].Model!.World.Gold);
        var names = Directory.GetFiles(temp.Path)
            .Select(Path.GetFileName)
            .Where(name => name?.StartsWith("test.srm", StringComparison.Ordinal) == true)
            .OrderBy(name => name, StringComparer.Ordinal)
            .ToArray();
        Assert.Equal(new[] { "test.srm", "test.srm.bak", "test.srm.bak.1" }, names);
    }

    [Fact]
    public void SaveSlotFile_RejectsInvalidPathsHashesSlotsModelsAndEmptySlotsWithoutWriting()
    {
        using var temp = new TempDirectory();
        var savePath = Path.Combine(temp.Path, "test.srm");
        File.Copy(TestSupport.HawkSrm, savePath);
        var originalBytes = File.ReadAllBytes(savePath);
        var service = new SaveFileService();
        var opened = service.OpenSaveFile(savePath);
        var validModel = TestSupport.CloneModel(opened.SaveFile.Slots[0].Model!);

        var badPath = Assert.Throws<SaveEditorException>(() => service.SaveSlotFile("not-a-save.txt", opened.Hash, 1, validModel));
        Assert.Equal(SaveErrorCode.Validation, badPath.Code);

        var badHash = Assert.Throws<SaveEditorException>(() => service.SaveSlotFile(savePath, "bad", 1, validModel));
        Assert.Equal(SaveErrorCode.Validation, badHash.Code);
        Assert.Contains("hash", badHash.Message, StringComparison.OrdinalIgnoreCase);

        var badSlot = Assert.Throws<SaveEditorException>(() => service.SaveSlotFile(savePath, opened.Hash, 4, validModel));
        Assert.Equal(SaveErrorCode.Validation, badSlot.Code);
        Assert.Contains("between 1 and 3", badSlot.Message);

        var badModel = TestSupport.CloneModel(validModel);
        badModel.World.MapWord = 0;
        var modelError = Assert.Throws<SaveEditorException>(() => service.SaveSlotFile(savePath, opened.Hash, 1, badModel));
        Assert.Equal(SaveErrorCode.Validation, modelError.Code);
        Assert.Contains("Field-map word", modelError.Message);
        TestSupport.AssertBytesEqual(originalBytes, File.ReadAllBytes(savePath));
        Assert.False(File.Exists($"{savePath}.bak"));

        var jpPath = Path.Combine(temp.Path, "jp.srm");
        File.Copy(TestSupport.JpSrm, jpPath);
        var jpBytes = File.ReadAllBytes(jpPath);
        var jpOpened = service.OpenSaveFile(jpPath);
        var jpModel = TestSupport.CloneModel(jpOpened.SaveFile.Slots[0].Model!);
        var emptySlot = Assert.Throws<SaveEditorException>(() => service.SaveSlotFile(jpPath, jpOpened.Hash, 3, jpModel));
        Assert.Equal(SaveErrorCode.Validation, emptySlot.Code);
        Assert.Contains("empty or invalid", emptySlot.Message, StringComparison.OrdinalIgnoreCase);
        TestSupport.AssertBytesEqual(jpBytes, File.ReadAllBytes(jpPath));
        Assert.False(File.Exists($"{jpPath}.bak"));
    }

    [Fact]
    public void CreateBackup_UsesIncrementingNames()
    {
        using var temp = new TempDirectory();
        var basePath = Path.Combine(temp.Path, "backup.srm");
        var payload = new byte[] { 1, 2, 3, 4 };
        Assert.Equal($"{basePath}.bak", SaveFileService.CreateBackup(basePath, payload));
        Assert.Equal($"{basePath}.bak.1", SaveFileService.CreateBackup(basePath, payload));
        Assert.Equal($"{basePath}.bak.2", SaveFileService.CreateBackup(basePath, payload));
        Assert.Equal(payload, File.ReadAllBytes($"{basePath}.bak"));
        Assert.Equal(payload, File.ReadAllBytes($"{basePath}.bak.1"));
        Assert.Equal(payload, File.ReadAllBytes($"{basePath}.bak.2"));
    }
}
