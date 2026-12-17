using System.Text.Json;

namespace Rs1SaveEditor.Core;

public sealed class SaveEditorSession
{
    private static readonly JsonSerializerOptions ModelJsonOptions = new() { WriteIndented = false };

    private readonly SaveFileService _service;
    private string? _path;
    private string? _hash;
    private ParsedSaveFile? _saveFile;
    private int _selectedSlotNumber;
    private SlotModel? _model;
    private string? _baselineJson;

    public SaveEditorSession(SaveFileService? service = null)
    {
        _service = service ?? new SaveFileService();
    }

    public bool HasFile => _path is not null;
    public string? FilePath => _path;
    public string? FileHash => _hash;
    public ParsedSaveFile? SaveFile => _saveFile;
    public int SelectedSlotNumber => _selectedSlotNumber;
    public SlotModel? Model => _model;
    public bool CanEdit => _model is not null;

    public SaveSlot? SelectedSlotInfo
    {
        get
        {
            if (_saveFile is null || _selectedSlotNumber < 1 || _selectedSlotNumber > _saveFile.Slots.Length)
            {
                return null;
            }
            return _saveFile.Slots[_selectedSlotNumber - 1];
        }
    }

    public bool IsDirty
    {
        get
        {
            if (_model is null || _baselineJson is null)
            {
                return false;
            }
            return !string.Equals(SerializeModel(_model), _baselineJson, StringComparison.Ordinal);
        }
    }

    public OpenSaveResult Open(string? path, string? baseDir = null)
    {
        var result = _service.OpenSaveFile(path, baseDir);
        _path = result.Path;
        _hash = result.Hash;
        _saveFile = result.SaveFile;
        _selectedSlotNumber = FirstActiveSlotNumber();
        LoadSelectedModel();
        return result;
    }

    public void Reload()
    {
        if (_path is null)
        {
            throw new SaveEditorException(SaveErrorCode.InvalidOperation, "No save file is open.");
        }
        var result = _service.OpenSaveFile(_path);
        _path = result.Path;
        _hash = result.Hash;
        _saveFile = result.SaveFile;
        if (_selectedSlotNumber < 1 || _selectedSlotNumber > SaveLayout.SlotCount)
        {
            _selectedSlotNumber = FirstActiveSlotNumber();
        }
        LoadSelectedModel();
    }

    public void SelectSlot(int slotNumber)
    {
        if (_saveFile is null)
        {
            throw new SaveEditorException(SaveErrorCode.InvalidOperation, "No save file is open.");
        }
        if (slotNumber < 1 || slotNumber > SaveLayout.SlotCount)
        {
            throw new SaveEditorException(
                SaveErrorCode.Validation,
                $"Slot number must be between 1 and {SaveLayout.SlotCount}.");
        }
        _selectedSlotNumber = slotNumber;
        LoadSelectedModel();
    }

    public void RevertSelectedSlot()
    {
        if (_saveFile is null)
        {
            throw new SaveEditorException(SaveErrorCode.InvalidOperation, "No save file is open.");
        }
        LoadSelectedModel();
    }

    public SaveSlotResult Save()
    {
        if (_path is null || _hash is null)
        {
            throw new SaveEditorException(SaveErrorCode.InvalidOperation, "No save file is open.");
        }
        if (_model is null)
        {
            throw new SaveEditorException(
                SaveErrorCode.Validation,
                $"Slot {_selectedSlotNumber} is empty or invalid and cannot be edited.");
        }
        var result = _service.SaveSlotFile(_path, _hash, _selectedSlotNumber, _model);
        _path = result.Path;
        _hash = result.Hash;
        _saveFile = result.SaveFile;
        LoadSelectedModel();
        return result;
    }

    private int FirstActiveSlotNumber()
    {
        if (_saveFile is not null)
        {
            foreach (var slot in _saveFile.Slots)
            {
                if (slot.Active)
                {
                    return slot.Index;
                }
            }
        }
        return 1;
    }

    private void LoadSelectedModel()
    {
        var slot = SelectedSlotInfo;
        if (slot is { Active: true, Model: not null })
        {
            _baselineJson = SerializeModel(slot.Model);
            _model = JsonSerializer.Deserialize<SlotModel>(_baselineJson, ModelJsonOptions)
                ?? throw new SaveEditorException(SaveErrorCode.Validation, "Could not copy the slot model.");
        }
        else
        {
            _baselineJson = null;
            _model = null;
        }
    }

    private static string SerializeModel(SlotModel model)
    {
        return JsonSerializer.Serialize(model, ModelJsonOptions);
    }
}
