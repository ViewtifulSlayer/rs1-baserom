using System.Text.Json;
using Rs1SaveEditor.Core;

namespace Rs1SaveEditor.Core.Tests;

internal static class TestSupport
{
    public static string RepoRoot { get; } = FindRepoRoot();
    public static string ArtifactsDir => Path.Combine(RepoRoot, "work", "artifacts");
    public static string HawkSrm => Path.Combine(ArtifactsDir, "en-saves", "hawk-complete.srm");
    public static string JpSrm => Path.Combine(ArtifactsDir, "rs1-jp-save-20261208.srm");

    public static string RequireFixture(string path)
    {
        Assert.True(File.Exists(path), $"Fixture save not found at {path}");
        return path;
    }

    public static byte[] ReadFixture(string path)
    {
        return File.ReadAllBytes(RequireFixture(path));
    }

    public static SlotModel LoadHawkSlot(out byte[] originalSlotBytes, out byte[] fileBytes)
    {
        fileBytes = ReadFixture(HawkSrm);
        originalSlotBytes = fileBytes.AsSpan(0, SaveLayout.SlotSize).ToArray();
        var parsed = SaveFormat.ParseSlot(originalSlotBytes, 1);
        Assert.True(parsed.Active);
        return CloneModel(parsed.Model!);
    }

    public static SlotModel CloneModel(SlotModel model)
    {
        var json = JsonSerializer.Serialize(model);
        return JsonSerializer.Deserialize<SlotModel>(json)
            ?? throw new InvalidOperationException("Could not clone test model.");
    }

    public static void AssertBytesEqual(byte[] expected, byte[] actual, string? message = null)
    {
        Assert.True(
            expected.AsSpan().SequenceEqual(actual),
            message ?? $"Expected {expected.Length} bytes to match {actual.Length} bytes.");
    }

    public static ushort ReadU16(byte[] bytes, int offset)
    {
        return (ushort)(bytes[offset] | (bytes[offset + 1] << 8));
    }

    private static string FindRepoRoot()
    {
        var directory = new DirectoryInfo(AppContext.BaseDirectory);
        while (directory is not null)
        {
            if (File.Exists(Path.Combine(directory.FullName, "tools", "save-editor", "save-format.mjs")))
            {
                return directory.FullName;
            }
            directory = directory.Parent;
        }
        throw new InvalidOperationException("Could not locate the rs1-baserom repository root from the test output directory.");
    }
}

internal sealed class TempDirectory : IDisposable
{
    public string Path { get; }

    public TempDirectory()
    {
        Path = System.IO.Path.Combine(System.IO.Path.GetTempPath(), $"rs1-save-editor-winforms-{Guid.NewGuid():N}");
        Directory.CreateDirectory(Path);
    }

    public void Dispose()
    {
        try
        {
            Directory.Delete(Path, recursive: true);
        }
        catch
        {
            // Test cleanup is best effort on Windows file handles.
        }
    }
}
