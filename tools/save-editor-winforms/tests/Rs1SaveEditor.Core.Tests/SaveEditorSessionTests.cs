using Rs1SaveEditor.Core;

namespace Rs1SaveEditor.Core.Tests;

public sealed class SaveEditorSessionTests
{
    [Fact]
    public void Open_DefaultsToFirstActiveSlot_AndTracksDirtyRevertAndSave()
    {
        using var temp = new TempDirectory();
        var savePath = Path.Combine(temp.Path, "session.srm");
        File.Copy(TestSupport.HawkSrm, savePath);
        var originalBytes = File.ReadAllBytes(savePath);
        var session = new SaveEditorSession();
        var opened = session.Open(savePath);

        Assert.True(session.HasFile);
        Assert.Equal(savePath, session.FilePath);
        Assert.Equal(opened.Hash, session.FileHash);
        Assert.Equal(1, session.SelectedSlotNumber);
        Assert.NotNull(session.Model);
        Assert.True(session.CanEdit);
        Assert.False(session.IsDirty);
        Assert.Equal(5294, session.Model!.World.Gold);

        session.Model.World.Gold = 4321;
        Assert.True(session.IsDirty);
        session.RevertSelectedSlot();
        Assert.False(session.IsDirty);
        Assert.Equal(5294, session.Model!.World.Gold);

        session.Model.World.Gold = 4321;
        var saved = session.Save();
        Assert.False(session.IsDirty);
        Assert.Equal(4321, session.Model!.World.Gold);
        Assert.Equal($"{savePath}.bak", saved.BackupPath);
        Assert.Equal(saved.Hash, session.FileHash);
        Assert.Equal(4321, SaveFormat.ParseSaveFile(File.ReadAllBytes(savePath)).Slots[0].Model!.World.Gold);
        TestSupport.AssertBytesEqual(originalBytes, File.ReadAllBytes($"{savePath}.bak"));

        session.Model.World.Gold = 1234;
        Assert.True(session.IsDirty);
        var second = session.Save();
        Assert.False(session.IsDirty);
        Assert.Equal($"{savePath}.bak.1", second.BackupPath);
        Assert.Equal(1234, SaveFormat.ParseSaveFile(File.ReadAllBytes(savePath)).Slots[0].Model!.World.Gold);
    }

    [Fact]
    public void SelectSlot_HandlesInactiveSlots_AndReloadRestoresValues()
    {
        using var temp = new TempDirectory();
        var savePath = Path.Combine(temp.Path, "jp.srm");
        File.Copy(TestSupport.JpSrm, savePath);
        var session = new SaveEditorSession();
        session.Open(savePath);

        Assert.Equal(1, session.SelectedSlotNumber);
        Assert.True(session.CanEdit);
        Assert.Equal(10, session.Model!.World.Gold);

        session.SelectSlot(2);
        Assert.Equal(2, session.SelectedSlotNumber);
        Assert.False(session.CanEdit);
        Assert.Null(session.Model);
        Assert.False(session.IsDirty);
        Assert.Equal(2, session.SaveFile!.Slots[1].Index);
        Assert.NotNull(session.SelectedSlotInfo);
        Assert.False(session.SelectedSlotInfo!.Active);
        var saveError = Assert.Throws<SaveEditorException>(() => session.Save());
        Assert.Contains("Slot 2 is empty or invalid", saveError.Message);

        session.SelectSlot(1);
        Assert.True(session.CanEdit);
        session.Model!.World.Gold = 99;
        Assert.True(session.IsDirty);
        session.Reload();
        Assert.False(session.IsDirty);
        Assert.Equal(10, session.Model!.World.Gold);
        Assert.Equal(1, session.SelectedSlotNumber);

        Assert.Throws<SaveEditorException>(() => session.SelectSlot(4));
    }

    [Fact]
    public void SaveStaleFile_KeepsDirtyChanges_AndReloadRecovers()
    {
        using var temp = new TempDirectory();
        var savePath = Path.Combine(temp.Path, "stale.srm");
        File.Copy(TestSupport.HawkSrm, savePath);
        var session = new SaveEditorSession();
        session.Open(savePath);
        session.Model!.World.Gold = 777;
        Assert.True(session.IsDirty);

        File.WriteAllBytes(savePath, TestSupport.ReadFixture(TestSupport.JpSrm));
        var stale = Assert.Throws<SaveEditorException>(() => session.Save());
        Assert.Equal(SaveErrorCode.Conflict, stale.Code);
        Assert.True(session.IsDirty);
        Assert.Equal(777, session.Model!.World.Gold);
        Assert.False(File.Exists($"{savePath}.bak"));

        session.Reload();
        Assert.False(session.IsDirty);
        Assert.Equal(10, session.Model!.World.Gold);
        Assert.Equal(1, session.SelectedSlotNumber);
    }

    [Fact]
    public void OpenInvalidFile_ThrowsWithoutChangingSession()
    {
        using var temp = new TempDirectory();
        var session = new SaveEditorSession();
        var error = Assert.Throws<SaveEditorException>(() => session.Open(Path.Combine(temp.Path, "missing.srm")));
        Assert.Equal(SaveErrorCode.NotFound, error.Code);
        Assert.False(session.HasFile);
        Assert.Null(session.Model);
    }
}
