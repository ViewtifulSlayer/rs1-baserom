using System.Text;
using Rs1SaveEditor.Core;

namespace Rs1SaveEditor.WinForms;

public sealed class MainForm : Form
{
    private const string AppTitle = "RS1 Save Editor";

    private readonly SaveEditorSession _session = new();
    private readonly Button _openButton = new();
    private readonly Button _reloadButton = new();
    private readonly Button _revertButton = new();
    private readonly Button _saveButton = new();
    private readonly Label _pathLabel = new();
    private readonly Label _metaLabel = new();
    private readonly Button[] _slotButtons = new Button[SaveLayout.SlotCount];
    private readonly Label _noFileLabel = new();
    private readonly Label _inactiveLabel = new();
    private readonly GroupBox _worldGroup = new();
    private readonly GroupBox _partyGroup = new();
    private readonly NumericUpDown _goldInput = MakeNumeric(0, ushort.MaxValue);
    private readonly NumericUpDown _jewelsInput = MakeNumeric(0, byte.MaxValue);
    private readonly NumericUpDown _partyCountInput = MakeNumeric(0, SaveLayout.PartyRecordCount);
    private readonly NumericUpDown _mapWordInput = MakeNumeric(SaveLayout.FieldMapWordMin, SaveLayout.FieldMapWordMax, hex: true);
    private readonly NumericUpDown[] _partyCharacterIds = CreateInputs(0, SaveLayout.CharacterTableCount - 1);
    private readonly NumericUpDown[] _partyHp = CreateInputs(0, ushort.MaxValue);
    private readonly NumericUpDown[] _partyMaxHp = CreateInputs(0, ushort.MaxValue);
    private readonly NumericUpDown[] _partyWp = CreateInputs(0, byte.MaxValue);
    private readonly NumericUpDown[] _partyMaxWp = CreateInputs(0, byte.MaxValue);
    private readonly Label _statusLabel = new();
    private readonly Label _messageLabel = new();
    private bool _updatingControls;

    public MainForm()
    {
        InitializeUi();
        RefreshEditorFromModel();
        UpdateUiState();
    }

    private void InitializeUi()
    {
        Text = AppTitle;
        MinimumSize = new Size(780, 620);
        Size = new Size(980, 760);
        StartPosition = FormStartPosition.CenterScreen;
        AutoScaleMode = AutoScaleMode.Font;

        var root = new TableLayoutPanel
        {
            Dock = DockStyle.Fill,
            ColumnCount = 1,
            RowCount = 5,
            Padding = new Padding(12)
        };
        root.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100F));
        root.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        root.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        root.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        root.RowStyles.Add(new RowStyle(SizeType.Percent, 100F));
        root.RowStyles.Add(new RowStyle(SizeType.AutoSize));

        var toolbar = new FlowLayoutPanel
        {
            Dock = DockStyle.Fill,
            AutoSize = true,
            WrapContents = false,
            Margin = new Padding(0, 0, 0, 10)
        };
        ConfigureButton(_openButton, "Open...", 92);
        ConfigureButton(_reloadButton, "Reload", 92);
        ConfigureButton(_revertButton, "Revert", 92);
        ConfigureButton(_saveButton, "Save changes", 112);
        _openButton.Click += (_, _) => OpenWithDialog();
        _reloadButton.Click += (_, _) => ReloadFromDisk();
        _revertButton.Click += (_, _) => RevertSelectedSlot();
        _saveButton.Click += (_, _) => SaveChanges();
        toolbar.Controls.AddRange(new Control[] { _openButton, _reloadButton, _revertButton, _saveButton });

        var filePanel = new TableLayoutPanel
        {
            Dock = DockStyle.Fill,
            ColumnCount = 1,
            RowCount = 2,
            AutoSize = true,
            AutoSizeMode = AutoSizeMode.GrowAndShrink,
            Margin = new Padding(0, 0, 0, 10),
            Padding = new Padding(8, 6, 8, 6),
            BackColor = SystemColors.ControlLight
        };
        filePanel.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100F));
        _pathLabel.AutoSize = false;
        _pathLabel.Dock = DockStyle.Fill;
        _pathLabel.Height = 22;
        _pathLabel.AutoEllipsis = true;
        _pathLabel.Margin = new Padding(0, 0, 0, 2);
        _metaLabel.AutoSize = true;
        _metaLabel.Dock = DockStyle.Fill;
        _metaLabel.Margin = new Padding(0);
        filePanel.Controls.Add(_pathLabel, 0, 0);
        filePanel.Controls.Add(_metaLabel, 0, 1);

        var slotsPanel = new TableLayoutPanel
        {
            Dock = DockStyle.Fill,
            ColumnCount = 1,
            RowCount = 2,
            AutoSize = true,
            AutoSizeMode = AutoSizeMode.GrowAndShrink,
            Margin = new Padding(0, 0, 0, 10)
        };
        var slotsHeading = new Label
        {
            Text = "Save slots",
            AutoSize = true,
            Margin = new Padding(0, 0, 0, 4)
        };
        var slotButtonsPanel = new FlowLayoutPanel
        {
            Dock = DockStyle.Fill,
            AutoSize = true,
            WrapContents = true,
            Margin = new Padding(0)
        };
        for (var index = 0; index < SaveLayout.SlotCount; index += 1)
        {
            var slotNumber = index + 1;
            var button = new Button
            {
                Size = new Size(280, 88),
                TextAlign = ContentAlignment.MiddleLeft,
                UseVisualStyleBackColor = true,
                Margin = new Padding(0, 0, 8, 8),
                Enabled = false,
                Text = $"Slot {slotNumber}"
            };
            button.Click += (_, _) => SelectSlotFromUi(slotNumber);
            _slotButtons[index] = button;
            slotButtonsPanel.Controls.Add(button);
        }
        slotsPanel.Controls.Add(slotsHeading, 0, 0);
        slotsPanel.Controls.Add(slotButtonsPanel, 0, 1);

        var editorStack = new FlowLayoutPanel
        {
            Dock = DockStyle.Fill,
            FlowDirection = FlowDirection.TopDown,
            WrapContents = false,
            AutoScroll = true,
            Margin = new Padding(0, 0, 0, 10),
            Padding = new Padding(0)
        };

        _noFileLabel.Text = "No save file open.";
        _noFileLabel.AutoSize = true;
        _noFileLabel.Margin = new Padding(4, 8, 4, 8);

        _inactiveLabel.AutoSize = true;
        _inactiveLabel.Visible = false;
        _inactiveLabel.Margin = new Padding(4, 8, 4, 8);

        BuildWorldGroup();
        BuildPartyGroup();
        editorStack.Controls.AddRange(new Control[] { _noFileLabel, _inactiveLabel, _worldGroup, _partyGroup });

        var statusPanel = new TableLayoutPanel
        {
            Dock = DockStyle.Fill,
            ColumnCount = 1,
            RowCount = 2,
            AutoSize = true,
            AutoSizeMode = AutoSizeMode.GrowAndShrink,
            Margin = new Padding(0)
        };
        statusPanel.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100F));
        _statusLabel.AutoSize = true;
        _statusLabel.Dock = DockStyle.Fill;
        _statusLabel.Margin = new Padding(2, 0, 2, 2);
        _messageLabel.AutoSize = true;
        _messageLabel.Dock = DockStyle.Fill;
        _messageLabel.ForeColor = SystemColors.GrayText;
        _messageLabel.Margin = new Padding(2, 0, 2, 0);
        _messageLabel.Text = "Open a .srm file to begin.";
        statusPanel.Controls.Add(_statusLabel, 0, 0);
        statusPanel.Controls.Add(_messageLabel, 0, 1);

        root.Controls.Add(toolbar, 0, 0);
        root.Controls.Add(filePanel, 0, 1);
        root.Controls.Add(slotsPanel, 0, 2);
        root.Controls.Add(editorStack, 0, 3);
        root.Controls.Add(statusPanel, 0, 4);
        Controls.Add(root);

        EnableDropTargets(this);
        FormClosing += MainForm_FormClosing;
    }

    private void BuildWorldGroup()
    {
        _worldGroup.Text = "World basics";
        _worldGroup.AutoSize = true;
        _worldGroup.AutoSizeMode = AutoSizeMode.GrowAndShrink;
        _worldGroup.Padding = new Padding(10);
        _worldGroup.Margin = new Padding(0, 0, 0, 10);
        _worldGroup.Visible = false;

        var layout = new TableLayoutPanel
        {
            AutoSize = true,
            AutoSizeMode = AutoSizeMode.GrowAndShrink,
            ColumnCount = 2,
            RowCount = 4,
            Padding = new Padding(4)
        };
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
        AddFieldRow(layout, 0, "Gold", _goldInput);
        AddFieldRow(layout, 1, "Jewels", _jewelsInput);
        AddFieldRow(layout, 2, "Active party members (0-6)", _partyCountInput);
        AddFieldRow(layout, 3, "Field-map word (hex, 0x0500-0x08FF)", _mapWordInput);
        _worldGroup.Controls.Add(layout);

        _goldInput.ValueChanged += InputValueChanged;
        _jewelsInput.ValueChanged += InputValueChanged;
        _partyCountInput.ValueChanged += InputValueChanged;
        _mapWordInput.ValueChanged += InputValueChanged;
    }

    private void BuildPartyGroup()
    {
        _partyGroup.Text = "Party members";
        _partyGroup.AutoSize = true;
        _partyGroup.AutoSizeMode = AutoSizeMode.GrowAndShrink;
        _partyGroup.Padding = new Padding(10);
        _partyGroup.Margin = new Padding(0, 0, 0, 10);
        _partyGroup.Visible = false;

        var layout = new TableLayoutPanel
        {
            AutoSize = true,
            AutoSizeMode = AutoSizeMode.GrowAndShrink,
            ColumnCount = 6,
            RowCount = SaveLayout.PartyRecordCount + 1,
            Padding = new Padding(4)
        };
        var headers = new[] { "#", "Character ID", "HP", "Max HP", "WP", "Max WP" };
        for (var column = 0; column < headers.Length; column += 1)
        {
            layout.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
            layout.Controls.Add(new Label
            {
                Text = headers[column],
                AutoSize = true,
                Margin = new Padding(6, 3, 6, 6)
            }, column, 0);
        }
        for (var row = 0; row < SaveLayout.PartyRecordCount; row += 1)
        {
            layout.Controls.Add(new Label
            {
                Text = (row + 1).ToString(),
                AutoSize = true,
                Margin = new Padding(6, 6, 6, 3)
            }, 0, row + 1);
            var inputs = new[]
            {
                _partyCharacterIds[row],
                _partyHp[row],
                _partyMaxHp[row],
                _partyWp[row],
                _partyMaxWp[row]
            };
            for (var column = 0; column < inputs.Length; column += 1)
            {
                inputs[column].Margin = new Padding(4, 3, 4, 3);
                inputs[column].AccessibleName = $"Party member {row + 1} {headers[column + 1]}";
                layout.Controls.Add(inputs[column], column + 1, row + 1);
                inputs[column].ValueChanged += InputValueChanged;
            }
        }
        _partyGroup.Controls.Add(layout);
    }

    private static void AddFieldRow(TableLayoutPanel layout, int row, string labelText, Control input)
    {
        layout.Controls.Add(new Label
        {
            Text = labelText,
            AutoSize = true,
            Margin = new Padding(4, 6, 12, 3)
        }, 0, row);
        input.Margin = new Padding(4, 3, 4, 3);
        layout.Controls.Add(input, 1, row);
    }

    private static void ConfigureButton(Button button, string text, int minimumWidth)
    {
        button.Text = text;
        button.AutoSize = true;
        button.MinimumSize = new Size(minimumWidth, 30);
        button.Margin = new Padding(0, 0, 8, 0);
        button.UseVisualStyleBackColor = true;
    }

    private static NumericUpDown MakeNumeric(decimal minimum, decimal maximum, bool hex = false)
    {
        return new NumericUpDown
        {
            Minimum = minimum,
            Maximum = maximum,
            Hexadecimal = hex,
            Width = hex ? 90 : 96,
            TextAlign = HorizontalAlignment.Right,
            ThousandsSeparator = false
        };
    }

    private static NumericUpDown[] CreateInputs(decimal minimum, decimal maximum)
    {
        var result = new NumericUpDown[SaveLayout.PartyRecordCount];
        for (var index = 0; index < result.Length; index += 1)
        {
            result[index] = MakeNumeric(minimum, maximum);
        }
        return result;
    }

    private void EnableDropTargets(Control control)
    {
        control.AllowDrop = true;
        control.DragEnter += MainForm_DragEnter;
        control.DragDrop += MainForm_DragDrop;
        foreach (Control child in control.Controls)
        {
            EnableDropTargets(child);
        }
    }

    private void InputValueChanged(object? sender, EventArgs e)
    {
        if (_updatingControls)
        {
            return;
        }
        ApplyInputsToModel();
    }

    private void ApplyInputsToModel()
    {
        var model = _session.Model;
        if (model is null)
        {
            return;
        }
        model.World.Gold = (ushort)_goldInput.Value;
        model.World.Jewels = (byte)_jewelsInput.Value;
        model.World.PartyCount = (byte)_partyCountInput.Value;
        model.World.MapWord = (ushort)_mapWordInput.Value;
        for (var index = 0; index < SaveLayout.PartyRecordCount; index += 1)
        {
            var member = model.Party[index];
            member.CharacterId = (byte)_partyCharacterIds[index].Value;
            member.Hp = (ushort)_partyHp[index].Value;
            member.MaxHp = (ushort)_partyMaxHp[index].Value;
            member.Wp = (byte)_partyWp[index].Value;
            member.MaxWp = (byte)_partyMaxWp[index].Value;
        }
        UpdateUiState();
    }

    private void RefreshEditorFromModel()
    {
        _updatingControls = true;
        try
        {
            var hasFile = _session.HasFile;
            var model = _session.Model;
            var editable = hasFile && model is not null;
            _noFileLabel.Visible = !hasFile;
            _inactiveLabel.Visible = hasFile && !editable;
            _worldGroup.Visible = editable;
            _partyGroup.Visible = editable;
            if (editable && model is not null)
            {
                _goldInput.Value = model.World.Gold;
                _jewelsInput.Value = model.World.Jewels;
                _partyCountInput.Value = model.World.PartyCount;
                _mapWordInput.Value = model.World.MapWord;
                for (var index = 0; index < SaveLayout.PartyRecordCount; index += 1)
                {
                    var member = model.Party[index];
                    _partyCharacterIds[index].Value = member.CharacterId;
                    _partyHp[index].Value = member.Hp;
                    _partyMaxHp[index].Value = member.MaxHp;
                    _partyWp[index].Value = member.Wp;
                    _partyMaxWp[index].Value = member.MaxWp;
                }
            }
            else if (hasFile)
            {
                _inactiveLabel.Text =
                    $"Slot {_session.SelectedSlotNumber} is empty or invalid (missing CD CD marker at +0x9FE) and cannot be edited.";
            }
        }
        finally
        {
            _updatingControls = false;
        }
    }

    private void UpdateUiState()
    {
        var hasFile = _session.HasFile;
        var editable = hasFile && _session.CanEdit;
        var dirty = _session.IsDirty;
        _reloadButton.Enabled = hasFile;
        _revertButton.Enabled = editable && dirty;
        _saveButton.Enabled = editable && dirty;
        foreach (var button in _slotButtons)
        {
            button.Enabled = hasFile;
        }

        Text = hasFile
            ? $"{Path.GetFileName(_session.FilePath)}{(dirty ? " *" : "")} - {AppTitle}"
            : AppTitle;
        if (hasFile)
        {
            _pathLabel.Text = _session.FilePath ?? "";
            _metaLabel.Text =
                $"{_session.SaveFile!.Size} bytes | SHA-256 {ShortHash(_session.FileHash ?? "")} | " +
                "Drop a .srm file anywhere on the window to open another save.";
        }
        else
        {
            _pathLabel.Text = "No save file open. Use Open... or drop a .srm file here.";
            _metaLabel.Text = "Existing .srm files open directly; saves write in place and create a .bak backup first.";
        }

        UpdateSlotButtons();
        UpdateStatusLabel();
    }

    private void UpdateSlotButtons()
    {
        for (var index = 0; index < _slotButtons.Length; index += 1)
        {
            var button = _slotButtons[index];
            if (!_session.HasFile || _session.SaveFile is null)
            {
                button.Text = $"Slot {index + 1}";
                continue;
            }
            var slot = _session.SaveFile.Slots[index];
            var selected = _session.SelectedSlotNumber == slot.Index;
            var prefix = selected ? "> " : "  ";
            if (slot.Active && slot.Model is not null)
            {
                var checksumLine = slot.Checksum.Ok
                    ? $"Checksum OK (0x{slot.Checksum.Stored:X4})"
                    : $"Checksum MISMATCH{Environment.NewLine}stored 0x{slot.Checksum.Stored:X4}, computed 0x{slot.Checksum.Computed:X4}";
                button.Text =
                    $"{prefix}Slot {slot.Index} - Active{Environment.NewLine}" +
                    $"{checksumLine}{Environment.NewLine}" +
                    $"Gold {slot.Model.World.Gold} | Party {slot.Model.World.PartyCount}/{SaveLayout.PartyRecordCount}";
            }
            else
            {
                button.Text = $"{prefix}Slot {slot.Index} - Empty{Environment.NewLine}No CD CD marker";
            }
        }
    }

    private void UpdateStatusLabel()
    {
        if (!_session.HasFile || _session.SelectedSlotInfo is not { } slotInfo)
        {
            _statusLabel.Text = "No file open.";
            return;
        }
        var text = new StringBuilder();
        text.Append($"Slot {_session.SelectedSlotNumber}: ");
        if (slotInfo.Active)
        {
            text.Append(slotInfo.Checksum.Ok ? "file checksum OK" : "file checksum MISMATCH");
            text.Append($" (stored 0x{slotInfo.Checksum.Stored:X4}, computed 0x{slotInfo.Checksum.Computed:X4})");
        }
        else
        {
            text.Append("empty (missing CD CD marker at +0x9FE)");
        }
        text.Append($" | {_session.SaveFile!.Size} bytes | SHA-256 {ShortHash(_session.FileHash ?? "")} | ");
        text.Append(_session.IsDirty ? "Unsaved changes" : "No unsaved changes");
        _statusLabel.Text = text.ToString();
    }

    private static string ShortHash(string hash)
    {
        return hash.Length <= 12 ? hash : $"{hash[..12]}...";
    }

    private bool ConfirmDiscardChanges()
    {
        if (!_session.IsDirty)
        {
            return true;
        }
        var result = MessageBox.Show(
            this,
            "This slot has unsaved changes. Discard them?",
            "Unsaved changes",
            MessageBoxButtons.YesNo,
            MessageBoxIcon.Warning,
            MessageBoxDefaultButton.Button2);
        return result == DialogResult.Yes;
    }

    private void OpenWithDialog()
    {
        if (!ConfirmDiscardChanges())
        {
            return;
        }
        using var dialog = new OpenFileDialog
        {
            Title = "Open RS1 save file",
            Filter = "SRM save files (*.srm)|*.srm",
            CheckFileExists = true,
            Multiselect = false,
            RestoreDirectory = true
        };
        if (dialog.ShowDialog(this) == DialogResult.OK)
        {
            OpenPath(dialog.FileName);
        }
    }

    private void OpenPath(string path)
    {
        try
        {
            _session.Open(path);
            _messageLabel.Text = $"Opened {Path.GetFileName(_session.FilePath)}.";
            RefreshEditorFromModel();
            UpdateUiState();
        }
        catch (Exception ex)
        {
            ShowError("Open failed", ex);
        }
    }

    private void ReloadFromDisk()
    {
        if (!_session.HasFile || !ConfirmDiscardChanges())
        {
            return;
        }
        try
        {
            _session.Reload();
            _messageLabel.Text = $"Reloaded {Path.GetFileName(_session.FilePath)} from disk.";
            RefreshEditorFromModel();
            UpdateUiState();
        }
        catch (Exception ex)
        {
            ShowError("Reload failed", ex);
        }
    }

    private void RevertSelectedSlot()
    {
        if (!_session.CanEdit)
        {
            return;
        }
        _session.RevertSelectedSlot();
        _messageLabel.Text = $"Reverted slot {_session.SelectedSlotNumber} to loaded values.";
        RefreshEditorFromModel();
        UpdateUiState();
    }

    private void SaveChanges()
    {
        if (!_session.CanEdit || !_session.IsDirty)
        {
            return;
        }
        try
        {
            var result = _session.Save();
            _messageLabel.Text =
                $"Saved slot {result.SlotNumber}. Backup: {result.BackupPath}. " +
                $"Checksum OK (0x{result.ChecksumAfter.Computed:X4}).";
            RefreshEditorFromModel();
            UpdateUiState();
        }
        catch (SaveEditorException ex) when (ex.Code == SaveErrorCode.Conflict)
        {
            MessageBox.Show(
                this,
                $"{ex.Message}{Environment.NewLine}{Environment.NewLine}Click Reload to load the current file from disk.",
                "Save failed",
                MessageBoxButtons.OK,
                MessageBoxIcon.Warning);
        }
        catch (Exception ex)
        {
            ShowError("Save failed", ex);
        }
    }

    private void SelectSlotFromUi(int slotNumber)
    {
        if (!_session.HasFile || _session.SelectedSlotNumber == slotNumber)
        {
            return;
        }
        if (!ConfirmDiscardChanges())
        {
            return;
        }
        _session.SelectSlot(slotNumber);
        _messageLabel.Text = $"Selected slot {slotNumber}.";
        RefreshEditorFromModel();
        UpdateUiState();
    }

    private void ShowError(string title, Exception exception)
    {
        MessageBox.Show(this, exception.Message, title, MessageBoxButtons.OK, MessageBoxIcon.Error);
    }

    private void MainForm_DragEnter(object? sender, DragEventArgs e)
    {
        if (e.Data?.GetDataPresent(DataFormats.FileDrop) == true)
        {
            var files = e.Data.GetData(DataFormats.FileDrop) as string[];
            e.Effect = files?.Any(path => path.EndsWith(".srm", StringComparison.OrdinalIgnoreCase)) == true
                ? DragDropEffects.Copy
                : DragDropEffects.None;
            return;
        }
        e.Effect = DragDropEffects.None;
    }

    private void MainForm_DragDrop(object? sender, DragEventArgs e)
    {
        if (e.Data?.GetDataPresent(DataFormats.FileDrop) != true)
        {
            return;
        }
        var files = e.Data.GetData(DataFormats.FileDrop) as string[];
        var path = files?.FirstOrDefault(file => file.EndsWith(".srm", StringComparison.OrdinalIgnoreCase));
        if (path is null || !ConfirmDiscardChanges())
        {
            return;
        }
        OpenPath(path);
    }

    private void MainForm_FormClosing(object? sender, FormClosingEventArgs e)
    {
        if (!ConfirmDiscardChanges())
        {
            e.Cancel = true;
        }
    }
}
