using System.Security.Cryptography;

namespace Rs1SaveEditor.Core;

public sealed class OpenSaveResult
{
    public string Path { get; init; } = "";
    public string Hash { get; init; } = "";
    public int Size { get; init; }
    public ParsedSaveFile SaveFile { get; init; } = new();
}

public sealed class SaveSlotResult
{
    public string Path { get; init; } = "";
    public int SlotNumber { get; init; }
    public string Hash { get; init; } = "";
    public int Size { get; init; }
    public ChecksumInfo ChecksumBefore { get; init; } = new(0, 0, false);
    public ChecksumInfo ChecksumAfter { get; init; } = new(0, 0, false);
    public string BackupPath { get; init; } = "";
    public ParsedSaveFile SaveFile { get; init; } = new();
}

public sealed class SaveFileService
{
    public static string ComputeSha256Hex(ReadOnlySpan<byte> bytes)
    {
        return Convert.ToHexString(SHA256.HashData(bytes)).ToLowerInvariant();
    }

    public static bool IsValidSha256Hex(string? hash)
    {
        return hash is { Length: 64 } && hash.All(char.IsAsciiHexDigit);
    }

    public static string ResolveInputPath(string? input, string? baseDir = null)
    {
        if (string.IsNullOrWhiteSpace(input))
        {
            throw new SaveEditorException(SaveErrorCode.Validation, "A .srm file path is required.");
        }
        var cleaned = input.Trim();
        string resolved;
        try
        {
            if (Path.IsPathRooted(cleaned))
            {
                resolved = Path.GetFullPath(cleaned);
            }
            else
            {
                var root = baseDir ?? Directory.GetCurrentDirectory();
                resolved = Path.GetFullPath(Path.Combine(root, cleaned));
            }
        }
        catch (Exception ex) when (ex is ArgumentException or NotSupportedException or PathTooLongException)
        {
            throw new SaveEditorException(SaveErrorCode.Validation, $"Invalid save file path: {ex.Message}", ex);
        }
        if (!resolved.EndsWith(".srm", StringComparison.OrdinalIgnoreCase))
        {
            throw new SaveEditorException(SaveErrorCode.Validation, "Only .srm save files are supported.");
        }
        return resolved;
    }

    public static byte[] ReadSaveFileBytes(string resolved)
    {
        FileAttributes attributes;
        try
        {
            attributes = File.GetAttributes(resolved);
        }
        catch (Exception ex) when (ex is FileNotFoundException or DirectoryNotFoundException)
        {
            throw new SaveEditorException(SaveErrorCode.NotFound, $"File not found: {resolved}", ex);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or NotSupportedException or ArgumentException)
        {
            throw new SaveEditorException(SaveErrorCode.IoError, $"Cannot access file: {ex.Message}", ex);
        }
        if ((attributes & FileAttributes.Directory) != 0)
        {
            throw new SaveEditorException(SaveErrorCode.Validation, "The selected path is not a regular file.");
        }

        byte[] buffer;
        try
        {
            buffer = File.ReadAllBytes(resolved);
        }
        catch (Exception ex) when (ex is FileNotFoundException or DirectoryNotFoundException)
        {
            throw new SaveEditorException(SaveErrorCode.NotFound, $"File not found: {resolved}", ex);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            throw new SaveEditorException(SaveErrorCode.IoError, $"Cannot access file: {ex.Message}", ex);
        }
        if (buffer.Length < SaveLayout.MinFileSize)
        {
            throw new SaveEditorException(
                SaveErrorCode.Validation,
                $"Save file must be at least {SaveLayout.MinFileSize} bytes (0x{SaveLayout.MinFileSize:X4}).");
        }
        return buffer;
    }

    public OpenSaveResult OpenSaveFile(string? path, string? baseDir = null)
    {
        var resolved = ResolveInputPath(path, baseDir);
        var buffer = ReadSaveFileBytes(resolved);
        var parsed = SaveFormat.ParseSaveFile(buffer);
        return new OpenSaveResult
        {
            Path = resolved,
            Hash = ComputeSha256Hex(buffer),
            Size = buffer.Length,
            SaveFile = parsed
        };
    }

    public SaveSlotResult SaveSlotFile(
        string? path,
        string? expectedHash,
        int slotNumber,
        SlotModel? model,
        string? baseDir = null)
    {
        var resolved = ResolveInputPath(path, baseDir);
        if (!IsValidSha256Hex(expectedHash))
        {
            throw new SaveEditorException(SaveErrorCode.Validation, "A valid file hash is required.");
        }
        if (slotNumber < 1 || slotNumber > SaveLayout.SlotCount)
        {
            throw new SaveEditorException(
                SaveErrorCode.Validation,
                $"Slot number must be between 1 and {SaveLayout.SlotCount}.");
        }

        var currentBuffer = ReadSaveFileBytes(resolved);
        var currentHash = ComputeSha256Hex(currentBuffer);
        if (!string.Equals(currentHash, expectedHash, StringComparison.OrdinalIgnoreCase))
        {
            throw new SaveEditorException(
                SaveErrorCode.Conflict,
                "The file changed on disk since it was opened. Re-open it before saving.");
        }

        var start = (slotNumber - 1) * SaveLayout.SlotSize;
        var originalSlot = currentBuffer.AsSpan(start, SaveLayout.SlotSize);
        if (!SaveFormat.SlotMarkerOk(originalSlot))
        {
            throw new SaveEditorException(
                SaveErrorCode.Validation,
                $"Slot {slotNumber} is empty or invalid and cannot be edited.");
        }
        var checksumBefore = SaveFormat.ChecksumInfo(originalSlot);
        var nextBuffer = SaveFormat.ReplaceSlot(currentBuffer, slotNumber, model);
        var checksumAfter = SaveFormat.ChecksumInfo(nextBuffer.AsSpan(start, SaveLayout.SlotSize));
        var backupPath = CreateBackup(resolved, currentBuffer);
        AtomicWrite(resolved, nextBuffer);
        var parsed = SaveFormat.ParseSaveFile(nextBuffer);
        return new SaveSlotResult
        {
            Path = resolved,
            SlotNumber = slotNumber,
            Hash = ComputeSha256Hex(nextBuffer),
            Size = nextBuffer.Length,
            ChecksumBefore = checksumBefore,
            ChecksumAfter = checksumAfter,
            BackupPath = backupPath,
            SaveFile = parsed
        };
    }

    public static string CreateBackup(string filePath, byte[] originalBytes)
    {
        for (var index = 0; ; index += 1)
        {
            var candidate = index == 0 ? $"{filePath}.bak" : $"{filePath}.bak.{index}";
            try
            {
                using var stream = new FileStream(candidate, FileMode.CreateNew, FileAccess.Write, FileShare.None);
                stream.Write(originalBytes, 0, originalBytes.Length);
                return candidate;
            }
            catch (IOException ex) when (File.Exists(candidate))
            {
                _ = ex;
                continue;
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
            {
                throw new SaveEditorException(SaveErrorCode.IoError, $"Could not create backup: {ex.Message}", ex);
            }
        }
    }

    private static void AtomicWrite(string filePath, byte[] bytes)
    {
        var directory = Path.GetDirectoryName(filePath) ?? Directory.GetCurrentDirectory();
        var tempPath = Path.Combine(
            directory,
            $".{Path.GetFileName(filePath)}.{Environment.ProcessId}.{Guid.NewGuid():N}.tmp");
        try
        {
            using (var stream = new FileStream(tempPath, FileMode.CreateNew, FileAccess.Write, FileShare.None))
            {
                stream.Write(bytes, 0, bytes.Length);
            }
            File.Move(tempPath, filePath, overwrite: true);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            try
            {
                if (File.Exists(tempPath))
                {
                    File.Delete(tempPath);
                }
            }
            catch
            {
                // Temporary file cleanup is best effort.
            }
            throw new SaveEditorException(SaveErrorCode.IoError, $"Could not write save file: {ex.Message}", ex);
        }
    }
}
