using System.Runtime.InteropServices;
using System.Text;
using Rs1SaveEditor.Core;

namespace Rs1SaveEditor.WinForms;

public sealed class MainForm : Form
{
    private const string AppTitle = "RS1 Save Editor";
    private const int WindowMargin = 24;

    private readonly SaveEditorSession _session = new();
    private readonly Button _openButton = new ThemedButton();
    private readonly Button _reloadButton = new ThemedButton();
    private readonly Button _revertButton = new ThemedButton();
    private readonly Button _saveButton = new ThemedButton();
    private readonly Button _themeButton = new ThemedButton();
    private readonly ThemeSettings _themeSettings;
    private readonly Label _pathLabel = new();
    private readonly Label _metaLabel = new();
    private readonly Label _fileHintLabel = new();
    private readonly TableLayoutPanel _railFileCard = new();
    private readonly FlowLayoutPanel _railPanel = new();
    private readonly Panel _workspaceHost = new();
    private readonly Button[] _slotButtons = new Button[SaveLayout.SlotCount];
    private readonly Button[] _sectionButtons = new Button[6];
    private readonly string[] _sectionTitles = { "World", "Party", "Magic", "Inventory", "Template Roster", "Raw Bytes" };
    private readonly Label _noFileLabel = new();
    private readonly Label _inactiveLabel = new();
    private readonly ThemedTabPage _worldTab = new("World");
    private readonly ThemedTabPage _partyTab = new("Party");
    private readonly ThemedTabPage _magicTab = new("Magic");
    private readonly ThemedTabPage _inventoryTab = new("Inventory");
    private readonly ThemedTabPage _templatesTab = new("Template Roster");
    private readonly ThemedTabPage _rawTab = new("Raw Bytes");
    private readonly GroupBox _worldGroup = new ThemedGroupBox();
    private readonly GroupBox _regionUnlockGroup = new ThemedGroupBox();
    private readonly GroupBox _areaConditionsGroup = new ThemedGroupBox();
    private readonly GroupBox _partyMemberGroup = new ThemedGroupBox();

    private readonly NumericUpDown _goldInput = MakeNumeric(0, ushort.MaxValue);
    private readonly NumericUpDown _jewelsInput = MakeNumeric(0, byte.MaxValue);
    private readonly NumericUpDown _partyCountInput = MakeNumeric(0, SaveLayout.PartyRecordCount);
    private readonly NumericUpDown _mapWordInput = MakeNumeric(SaveLayout.FieldMapWordMin, SaveLayout.FieldMapWordMax, hex: true);
    private readonly ComboBox _areaNameSelect = new ThemedComboBox();
    private readonly NumericUpDown _areaNameRawInput = MakeNumeric(0, byte.MaxValue);
    private readonly Label _areaNameStatusLabel = new();
    private readonly NumericUpDown _regionWordInput = MakeNumeric(0, ushort.MaxValue);
    private readonly CheckBox[] _regionBitChecks = new CheckBox[SaveCatalog.RegionUnlockBits.Count];
    private readonly Label _regionSummaryLabel = new();
    private readonly NumericUpDown[] _areaConditionInputs = CreateInputs(SaveLayout.AreaConditionCount, 0, byte.MaxValue);
    private readonly CheckBox[][] _areaConditionChecks = new CheckBox[SaveLayout.AreaConditionCount][];
    private readonly Label[] _areaConditionWarnings = new Label[SaveLayout.AreaConditionCount];
    private readonly Button _areaFoldToggle = new ThemedButton();
    private readonly FlowLayoutPanel _areaConditionsBody = new();
    private readonly Label _areaSafeSummary = new();
    private readonly Label _areaWarningSummary = new();

    private readonly ComboBox _partyMemberSelector = MakeMemberSelector();
    private readonly Label _partyActiveNote = new();
    private readonly ComboBox _partyCharacterId = MakeCharacterCombo();
    private readonly Label _partyCharacterInfo = new();
    private readonly NumericUpDown[] _partyNameCodes = CreateInputs(SaveLayout.NameLength, 0, byte.MaxValue);
    private readonly Label _partyNamePreview = new();
    private readonly NumericUpDown _partyHp = MakeNumeric(0, ushort.MaxValue);
    private readonly NumericUpDown _partyMaxHp = MakeNumeric(0, ushort.MaxValue);
    private readonly NumericUpDown _partyWp = MakeNumeric(0, byte.MaxValue);
    private readonly NumericUpDown _partyMaxWp = MakeNumeric(0, byte.MaxValue);
    private readonly NumericUpDown[] _partyStats = CreateInputs(SaveLayout.StatsCount, 0, byte.MaxValue);
    private readonly ItemPickerControl[] _partyArmor = CreateItemPickers(SaveLayout.ArmorCount);
    private readonly NumericUpDown[] _partyArmorAux = CreateInputs(SaveLayout.ArmorCount, 0, byte.MaxValue);
    private readonly ItemPickerControl[] _partyWeaponIds = CreateItemPickers(SaveLayout.WeaponCount);
    private readonly NumericUpDown[] _partyWeaponUses = CreateInputs(SaveLayout.WeaponCount, 0, byte.MaxValue);
    private readonly NumericUpDown _partySexHand = MakeNumeric(0, byte.MaxValue);
    private readonly NumericUpDown _partyStatusWord = MakeNumeric(0, ushort.MaxValue);
    private readonly NumericUpDown _partyReservedWord = MakeNumeric(0, ushort.MaxValue);
    private readonly NumericUpDown _partyStateGate = MakeNumeric(0, ushort.MaxValue);
    private readonly NumericUpDown _partyArmorLead = MakeNumeric(0, byte.MaxValue);
    private readonly Button _partyAdvancedToggle = new ThemedButton();
    private readonly FlowLayoutPanel _partyAdvancedBody = new();

    private readonly ComboBox _magicMemberSelector = MakeMemberSelector();
    private readonly MagicColumnsEditor _magicColumns = new();

    private readonly ItemPickerControl[] _inventoryPickers = CreateItemPickers(SaveLayout.InventorySlots);
    private readonly NumericUpDown[] _inventoryQty = CreateInputs(SaveLayout.InventorySlots, 0, byte.MaxValue);

    private readonly GroupBox _templateCopyGroup = new ThemedGroupBox();
    private readonly ComboBox _templateCopySource = MakeTemplateCopySourceCombo();
    private readonly ComboBox _templateCopyTarget = MakeTemplateCopyTargetCombo();
    private readonly Button _templateCopyButton = new ThemedButton();
    private readonly ListView _templateRoster = new ThemedListView();
    private readonly GroupBox _templateGroup = new ThemedGroupBox();
    private readonly Label _templateOffsetCaption = new();
    private readonly ComboBox _templateCharacterId = MakeCharacterCombo();
    private readonly Label _templateCharacterInfo = new();
    private readonly NumericUpDown _templateSexHand = MakeNumeric(0, byte.MaxValue);
    private readonly NumericUpDown _templateStatusWord = MakeNumeric(0, ushort.MaxValue);
    private readonly NumericUpDown _templateReservedWord = MakeNumeric(0, ushort.MaxValue);
    private readonly NumericUpDown _templateStateGate = MakeNumeric(0, ushort.MaxValue);
    private readonly NumericUpDown _templateArmorLead = MakeNumeric(0, byte.MaxValue);
    private readonly NumericUpDown _templateHp = MakeNumeric(0, ushort.MaxValue);
    private readonly NumericUpDown _templateMaxHp = MakeNumeric(0, ushort.MaxValue);
    private readonly NumericUpDown _templateWp = MakeNumeric(0, byte.MaxValue);
    private readonly NumericUpDown _templateMaxWp = MakeNumeric(0, byte.MaxValue);
    private readonly NumericUpDown[] _templateStats = CreateInputs(SaveLayout.StatsCount, 0, byte.MaxValue);
    private readonly MagicColumnsEditor _templateMagic = new("Template ", "body", 0x14);
    private readonly ItemPickerControl[] _templateArmor = CreateItemPickers(SaveLayout.ArmorCount);
    private readonly NumericUpDown[] _templateArmorAux = CreateInputs(SaveLayout.ArmorCount, 0, byte.MaxValue);
    private readonly ItemPickerControl[] _templateWeaponIds = CreateItemPickers(SaveLayout.WeaponCount);
    private readonly NumericUpDown[] _templateWeaponUses = CreateInputs(SaveLayout.WeaponCount, 0, byte.MaxValue);

    private readonly Label _rawTitleLabel = new();
    private readonly Label _rawDescriptionLabel = new();
    private readonly Label _rawSummaryLabel = new();
    private readonly Label _rawDirtyNote = new();
    private readonly DataGridView _rawGrid = new();
    private readonly Font _rawHexFont = new("Consolas", 9F);

    private readonly Label _statusLabel = new();
    private readonly Label _messageLabel = new();
    private ThemedTabPage[] _sectionPages = [];
    private Font? _selectedBoldFont;
    private int _selectedSection;
    private int _selectedPartyMember;
    private int _selectedMagicMember;
    private int _selectedTemplate;
    private bool _updatingControls;
    private EditorTheme _theme;

    public MainForm()
        : this(null)
    {
    }

    public MainForm(ThemeSettings? themeSettings)
    {
        _themeSettings = themeSettings ?? new ThemeSettings();
        _theme = _themeSettings.LoadTheme();
        InitializeUi();
        RefreshEditorFromModel();
        UpdateUiState();
        ApplyEditorTheme(_theme, save: false);
    }

    private void InitializeUi()
    {
        Text = AppTitle;
        var workingArea = Screen.FromPoint(Cursor.Position).WorkingArea;
        var availableWidth = Math.Max(320, workingArea.Width - WindowMargin);
        var availableHeight = Math.Max(240, workingArea.Height - WindowMargin);
        var minimumSize = new Size(
            Math.Min(1140, availableWidth),
            Math.Min(700, availableHeight));
        MinimumSize = minimumSize;
        Size = new Size(
            Math.Max(minimumSize.Width, Math.Min(1180, availableWidth)),
            Math.Max(minimumSize.Height, Math.Min(840, availableHeight)));
        StartPosition = FormStartPosition.Manual;
        Location = new Point(
            workingArea.Left + Math.Max(0, (workingArea.Width - Width) / 2),
            workingArea.Top + Math.Max(0, (workingArea.Height - Height) / 2));
        AutoScaleMode = AutoScaleMode.Font;
        _selectedBoldFont = new Font(Font, FontStyle.Bold);

        var root = new TableLayoutPanel
        {
            Dock = DockStyle.Fill,
            ColumnCount = 1,
            RowCount = 3,
            Padding = new Padding(12)
        };
        root.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100F));
        root.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        root.RowStyles.Add(new RowStyle(SizeType.Percent, 100F));
        root.RowStyles.Add(new RowStyle(SizeType.AutoSize));

        var toolbar = new FlowLayoutPanel
        {
            Dock = DockStyle.Fill,
            AutoSize = true,
            WrapContents = false,
            Margin = new Padding(0, 0, 0, 8)
        };
        ConfigureButton(_openButton, "Open...", 92);
        ConfigureButton(_reloadButton, "Reload", 92);
        ConfigureButton(_revertButton, "Revert", 92);
        ConfigureButton(_saveButton, "Save changes", 112);
        ConfigureButton(_themeButton, "Dark mode", 112);
        _themeButton.Margin = new Padding(16, 0, 0, 0);
        _themeButton.AccessibleName = "Switch to dark mode";
        _openButton.Click += (_, _) => OpenWithDialog();
        _reloadButton.Click += (_, _) => ReloadFromDisk();
        _revertButton.Click += (_, _) => RevertSelectedSlot();
        _saveButton.Click += (_, _) => SaveChanges();
        _themeButton.Click += (_, _) => ToggleTheme();
        toolbar.Controls.AddRange(new Control[] { _openButton, _reloadButton, _revertButton, _saveButton, _themeButton });

        var body = new TableLayoutPanel
        {
            Dock = DockStyle.Fill,
            ColumnCount = 2,
            RowCount = 1,
            Margin = new Padding(0)
        };
        body.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 264F));
        body.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100F));
        body.RowStyles.Add(new RowStyle(SizeType.Percent, 100F));

        _railPanel.Dock = DockStyle.Fill;
        _railPanel.FlowDirection = FlowDirection.TopDown;
        _railPanel.WrapContents = false;
        _railPanel.AutoScroll = true;
        _railPanel.Padding = new Padding(0);
        _railPanel.Margin = new Padding(0, 0, 10, 0);
        _railPanel.ClientSizeChanged += (_, _) => ResizeRail();

        _railFileCard.ColumnCount = 1;
        _railFileCard.RowCount = 4;
        _railFileCard.Padding = new Padding(8, 5, 8, 6);
        _railFileCard.Margin = new Padding(0, 0, 0, 6);
        _railFileCard.BackColor = SystemColors.ControlLight;
        _railFileCard.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100F));
        for (var row = 0; row < 4; row += 1)
        {
            _railFileCard.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        }
        _railFileCard.Controls.Add(new Label
        {
            Text = "SAVE FILE",
            AutoSize = true,
            ForeColor = SystemColors.GrayText,
            Margin = new Padding(0, 0, 0, 3)
        }, 0, 0);
        _pathLabel.AutoSize = false;
        _pathLabel.Dock = DockStyle.Fill;
        _pathLabel.Height = 22;
        _pathLabel.AutoEllipsis = true;
        _pathLabel.Margin = new Padding(0, 0, 0, 2);
        _metaLabel.AutoSize = true;
        _metaLabel.Dock = DockStyle.Fill;
        _metaLabel.Margin = new Padding(0);
        _fileHintLabel.AutoSize = true;
        _fileHintLabel.Dock = DockStyle.Fill;
        _fileHintLabel.ForeColor = SystemColors.GrayText;
        _fileHintLabel.Margin = new Padding(0, 4, 0, 0);
        _fileHintLabel.Text = "Existing .srm files open directly; saves write in place and create a .bak backup first.";
        _railFileCard.Controls.Add(_pathLabel, 0, 1);
        _railFileCard.Controls.Add(_metaLabel, 0, 2);
        _railFileCard.Controls.Add(_fileHintLabel, 0, 3);
        _railPanel.Controls.Add(_railFileCard);

        _railPanel.Controls.Add(new Label
        {
            Text = "SAVE SLOTS",
            AutoSize = true,
            ForeColor = SystemColors.GrayText,
            Margin = new Padding(2, 0, 0, 3)
        });
        for (var index = 0; index < SaveLayout.SlotCount; index += 1)
        {
            var slotNumber = index + 1;
            var button = new ThemedButton
            {
                TextAlign = ContentAlignment.MiddleLeft,
                UseVisualStyleBackColor = true,
                Margin = new Padding(0, 0, 0, 4),
                Enabled = false,
                Text = $"Slot {slotNumber}",
                Height = 48
            };
            button.Click += (_, _) => SelectSlotFromUi(slotNumber);
            _slotButtons[index] = button;
            _railPanel.Controls.Add(button);
        }

        _railPanel.Controls.Add(new Label
        {
            Text = "SECTIONS",
            AutoSize = true,
            ForeColor = SystemColors.GrayText,
            Margin = new Padding(2, 3, 0, 3)
        });
        for (var index = 0; index < _sectionButtons.Length; index += 1)
        {
            var sectionIndex = index;
            var button = new ThemedButton
            {
                Text = $"  {_sectionTitles[index]}",
                AccessibleName = $"Show {_sectionTitles[index]} section",
                AutoSize = false,
                Height = 28,
                TextAlign = ContentAlignment.MiddleLeft,
                UseVisualStyleBackColor = true,
                Margin = new Padding(0, 0, 0, 2)
            };
            button.Click += (_, _) => SelectSection(sectionIndex);
            _sectionButtons[index] = button;
            _railPanel.Controls.Add(button);
        }

        _workspaceHost.Dock = DockStyle.Fill;
        _workspaceHost.Margin = new Padding(0);
        _noFileLabel.Text = "No save file open.";
        _noFileLabel.Dock = DockStyle.Fill;
        _noFileLabel.TextAlign = ContentAlignment.MiddleCenter;
        _inactiveLabel.AutoSize = false;
        _inactiveLabel.Dock = DockStyle.Fill;
        _inactiveLabel.TextAlign = ContentAlignment.MiddleCenter;
        _inactiveLabel.Visible = false;
        BuildTabs();
        foreach (var page in _sectionPages)
        {
            page.Dock = DockStyle.Fill;
            _workspaceHost.Controls.Add(page);
        }
        _workspaceHost.Controls.Add(_noFileLabel);
        _workspaceHost.Controls.Add(_inactiveLabel);

        body.Controls.Add(_railPanel, 0, 0);
        body.Controls.Add(_workspaceHost, 1, 0);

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
        root.Controls.Add(body, 0, 1);
        root.Controls.Add(statusPanel, 0, 2);
        Controls.Add(root);

        EnableDropTargets(this);
        FormClosing += MainForm_FormClosing;
        Shown += (_, _) =>
        {
            ResizeRail();
            FitAllWorkspacePages();
        };
    }

    private void BuildTabs()
    {
        _sectionPages = new[] { _worldTab, _partyTab, _magicTab, _inventoryTab, _templatesTab, _rawTab };
        BuildWorldTab();
        BuildPartyTab();
        BuildMagicTab();
        BuildInventoryTab();
        BuildTemplatesTab();
        BuildRawBytesTab();
        foreach (var page in _sectionPages)
        {
            page.Visible = false;
        }
    }

    private void BuildWorldTab()
    {
        var scroll = CreateTabScrollPanel();
        BuildWorldGroup();
        scroll.Controls.Add(_worldGroup);
        BuildRegionUnlockGroup();
        scroll.Controls.Add(_regionUnlockGroup);
        BuildAreaConditionsGroup();
        scroll.Controls.Add(_areaConditionsGroup);
        _worldTab.Controls.Add(scroll);
    }

    private void BuildWorldGroup()
    {
        _worldGroup.Text = "World basics";
        _worldGroup.AutoSize = true;
        _worldGroup.AutoSizeMode = AutoSizeMode.GrowAndShrink;
        _worldGroup.Padding = new Padding(8, 6, 8, 7);
        _worldGroup.Margin = new Padding(0, 0, 0, 7);

        var layout = new TableLayoutPanel
        {
            AutoSize = true,
            AutoSizeMode = AutoSizeMode.GrowAndShrink,
            ColumnCount = 2,
            RowCount = 7,
            Padding = new Padding(2)
        };
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
        AddFieldRow(layout, 0, "Gold", _goldInput);
        AddFieldRow(layout, 1, "Jewels", _jewelsInput);
        AddFieldRow(layout, 2, "Active party members (0-6)", _partyCountInput);
        AddFieldRow(layout, 3, "Field-map word (hex, 0x0500-0x08FF)", _mapWordInput);

        _areaNameSelect.AccessibleName = "Save-screen area label (display only) named id";
        _areaNameSelect.DropDownStyle = ComboBoxStyle.DropDownList;
        _areaNameSelect.Width = 400;
        _areaNameSelect.DropDownWidth = 540;
        _areaNameSelect.MaxDropDownItems = 20;
        _areaNameSelect.Margin = new Padding(0, 0, 8, 0);
        foreach (var entry in SaveCatalog.AreaNames)
        {
            _areaNameSelect.Items.Add(SaveCatalog.AreaNameOptionText(entry));
        }
        _areaNameSelect.Items.Add("Unlisted / raw id");
        _areaNameSelect.SelectedIndexChanged += AreaNameSelectChanged;
        _areaNameRawInput.AccessibleName = "Save-screen area label (display only) raw id (0-255)";
        _areaNameRawInput.Width = 80;
        _areaNameRawInput.Margin = new Padding(0, 0, 4, 0);
        _areaNameRawInput.ValueChanged += AreaNameRawValueChanged;
        var areaNameRow = new FlowLayoutPanel
        {
            AutoSize = true,
            AutoSizeMode = AutoSizeMode.GrowAndShrink,
            WrapContents = false,
            Margin = new Padding(0),
            Padding = new Padding(0)
        };
        areaNameRow.Controls.Add(_areaNameSelect);
        areaNameRow.Controls.Add(_areaNameRawInput);
        AddFieldRow(layout, 4, "Save-screen area label", areaNameRow);
        areaNameRow.Margin = new Padding(4, 3, 4, 3);

        _areaNameStatusLabel.AutoSize = true;
        _areaNameStatusLabel.AccessibleName = "Save-screen area label status";
        _areaNameStatusLabel.ForeColor = SystemColors.GrayText;
        _areaNameStatusLabel.MaximumSize = new Size(920, 0);
        _areaNameStatusLabel.Margin = new Padding(4, 2, 4, 2);
        layout.Controls.Add(_areaNameStatusLabel, 0, 5);
        layout.SetColumnSpan(_areaNameStatusLabel, 2);

        var areaNameHint = new Label
        {
            Text = "slot+0x9A3 ($7E:11A3), 8-bit label id. Printed by the $66 text command as the save-screen area name; does not change the field-map word, coordinates, or party location.",
            AutoSize = true,
            ForeColor = SystemColors.GrayText,
            MaximumSize = new Size(920, 0),
            Margin = new Padding(4, 0, 4, 4)
        };
        layout.Controls.Add(areaNameHint, 0, 6);
        layout.SetColumnSpan(areaNameHint, 2);
        _worldGroup.Controls.Add(layout);

        _goldInput.ValueChanged += InputValueChanged;
        _jewelsInput.ValueChanged += InputValueChanged;
        _partyCountInput.ValueChanged += InputValueChanged;
        _mapWordInput.ValueChanged += InputValueChanged;
    }

    private void RefreshAreaNameControls(SlotModel model)
    {
        var id = model.World.AreaNameId;
        _areaNameRawInput.Value = Math.Clamp((int)id, 0, byte.MaxValue);
        SyncAreaNameSelect(id);
        _areaNameStatusLabel.Text = SaveCatalog.AreaNameStatusText(id);
    }

    private void SyncAreaNameSelect(byte id)
    {
        if (_areaNameSelect.Items.Count == 0)
        {
            return;
        }
        var targetIndex = -1;
        for (var index = 0; index < SaveCatalog.AreaNames.Count; index += 1)
        {
            if (SaveCatalog.AreaNames[index].Id == id)
            {
                targetIndex = index;
                break;
            }
        }
        if (targetIndex < 0)
        {
            targetIndex = _areaNameSelect.Items.Count - 1;
        }
        if (_areaNameSelect.SelectedIndex != targetIndex)
        {
            _areaNameSelect.SelectedIndex = targetIndex;
        }
    }

    private void AreaNameSelectChanged(object? sender, EventArgs e)
    {
        if (_updatingControls || _areaNameSelect.SelectedIndex < 0)
        {
            return;
        }
        if (_areaNameSelect.SelectedIndex >= SaveCatalog.AreaNames.Count)
        {
            _areaNameRawInput.Focus();
            _areaNameRawInput.Select(0, _areaNameRawInput.Text.Length);
            return;
        }
        var id = (byte)SaveCatalog.AreaNames[_areaNameSelect.SelectedIndex].Id;
        WithUpdating(() => _areaNameRawInput.Value = id);
        ApplyAreaNameId(id);
    }

    private void AreaNameRawValueChanged(object? sender, EventArgs e)
    {
        if (_updatingControls)
        {
            return;
        }
        var id = (byte)_areaNameRawInput.Value;
        WithUpdating(() => SyncAreaNameSelect(id));
        ApplyAreaNameId(id);
    }

    private void ApplyAreaNameId(byte id)
    {
        _areaNameStatusLabel.Text = SaveCatalog.AreaNameStatusText(id);
        ApplyInputsToModel();
        UpdateUiState();
    }

    private void BuildRegionUnlockGroup()
    {
        _regionUnlockGroup.Text = "Unlocked world maps";
        _regionUnlockGroup.AutoSize = true;
        _regionUnlockGroup.AutoSizeMode = AutoSizeMode.GrowAndShrink;
        _regionUnlockGroup.Padding = new Padding(8, 6, 8, 7);
        _regionUnlockGroup.Margin = new Padding(0, 0, 0, 7);

        var content = CreateCardContent(_regionUnlockGroup, "slot+0x89D · $7E:109D-$109E");
        var toolbar = new FlowLayoutPanel
        {
            AutoSize = true,
            AutoSizeMode = AutoSizeMode.GrowAndShrink,
            WrapContents = true,
            Margin = new Padding(0, 0, 0, 4)
        };
        toolbar.Controls.Add(new Label
        {
            Text = "Word (0-65535)",
            AutoSize = true,
            Margin = new Padding(4, 7, 4, 0)
        });
        _regionWordInput.Width = 90;
        _regionWordInput.AccessibleName = "Region unlock word";
        _regionWordInput.Margin = new Padding(4, 3, 10, 3);
        _regionWordInput.ValueChanged += RegionWordValueChanged;
        toolbar.Controls.Add(_regionWordInput);
        foreach (var preset in SaveCatalog.RegionUnlockPresets)
        {
            var value = preset.Value;
            var button = new ThemedButton
            {
                Text = preset.Name,
                AccessibleName = $"Apply {preset.Name} preset to region unlocks",
                AutoSize = true,
                MinimumSize = new Size(0, 26),
                Margin = new Padding(0, 3, 6, 3),
                UseVisualStyleBackColor = true
            };
            button.Click += (_, _) => ApplyRegionPreset(value);
            toolbar.Controls.Add(button);
        }
        content.Controls.Add(toolbar);

        var grid = new TableLayoutPanel
        {
            AutoSize = true,
            AutoSizeMode = AutoSizeMode.GrowAndShrink,
            ColumnCount = 2,
            RowCount = (SaveCatalog.RegionUnlockBits.Count + 1) / 2,
            Padding = new Padding(2)
        };
        grid.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
        grid.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
        for (var index = 0; index < SaveCatalog.RegionUnlockBits.Count; index += 1)
        {
            var definition = SaveCatalog.RegionUnlockBits[index];
            var checkbox = new CheckBox
            {
                Text = $"0x{definition.Mask:X4} {definition.Name}",
                AccessibleName = $"Region bit {definition.Bit} (0x{definition.Mask:X4}): {definition.Name}",
                AutoSize = true,
                Margin = new Padding(4, 3, 12, 3)
            };
            checkbox.CheckedChanged += (_, _) => RegionBitCheckChanged();
            _regionBitChecks[index] = checkbox;
            grid.Controls.Add(checkbox, index % 2, index / 2);
        }
        content.Controls.Add(grid);

        _regionSummaryLabel.AutoSize = true;
        _regionSummaryLabel.AccessibleName = "Region unlock summary";
        _regionSummaryLabel.ForeColor = SystemColors.GrayText;
        _regionSummaryLabel.MaximumSize = new Size(920, 0);
        _regionSummaryLabel.Margin = new Padding(4, 4, 4, 2);
        content.Controls.Add(_regionSummaryLabel);
        content.Controls.Add(new Label
        {
            Text = "One bit per world-map number; maps 5-7 are shared-record Ligau aliases, and bit 10 is the fake Ligau map excluded by the safe-maps preset. The raw word stays synchronized with the checkboxes.",
            AutoSize = true,
            ForeColor = SystemColors.GrayText,
            MaximumSize = new Size(920, 0),
            Margin = new Padding(4, 0, 4, 4)
        });
    }

    private void BuildAreaConditionsGroup()
    {
        _areaConditionsGroup.Text = "Location / area unlock bits";
        _areaConditionsGroup.AutoSize = true;
        _areaConditionsGroup.AutoSizeMode = AutoSizeMode.GrowAndShrink;
        _areaConditionsGroup.Padding = new Padding(8, 6, 8, 7);
        _areaConditionsGroup.Margin = new Padding(0, 0, 0, 7);

        var content = CreateCardContent(_areaConditionsGroup, "slot+0x89F..0x8A8 · $7E:109F-$10A8");
        var header = new FlowLayoutPanel
        {
            AutoSize = true,
            AutoSizeMode = AutoSizeMode.GrowAndShrink,
            WrapContents = true,
            Margin = new Padding(0, 0, 0, 2)
        };
        _areaFoldToggle.AutoSize = true;
        _areaFoldToggle.MinimumSize = new Size(72, 26);
        _areaFoldToggle.Margin = new Padding(2, 0, 8, 0);
        _areaFoldToggle.UseVisualStyleBackColor = true;
        _areaFoldToggle.Click += (_, _) => ToggleAreaConditionsFold();
        header.Controls.Add(_areaFoldToggle);
        _areaSafeSummary.Text = "No broken bits enabled";
        _areaSafeSummary.AutoSize = true;
        _areaSafeSummary.ForeColor = SystemColors.GrayText;
        _areaSafeSummary.Margin = new Padding(4, 6, 4, 0);
        header.Controls.Add(_areaSafeSummary);
        _areaWarningSummary.AutoSize = true;
        _areaWarningSummary.ForeColor = Color.DarkRed;
        _areaWarningSummary.Margin = new Padding(4, 6, 4, 0);
        _areaWarningSummary.Visible = false;
        header.Controls.Add(_areaWarningSummary);
        content.Controls.Add(header);

        _areaConditionsBody.FlowDirection = FlowDirection.TopDown;
        _areaConditionsBody.WrapContents = false;
        _areaConditionsBody.AutoSize = true;
        _areaConditionsBody.AutoSizeMode = AutoSizeMode.GrowAndShrink;
        _areaConditionsBody.Margin = new Padding(0);
        _areaConditionsBody.Padding = new Padding(0);
        _areaConditionsBody.Visible = false;
        _areaConditionsBody.Controls.Add(new Label
        {
            Text = "Ten country-pair condition bytes. Each byte stores four bits for an even country id in the high nibble and four for the following odd id in the low nibble. Broken bits are marked and warn when enabled.",
            AutoSize = true,
            ForeColor = SystemColors.GrayText,
            MaximumSize = new Size(920, 0),
            Margin = new Padding(4, 0, 4, 4)
        });

        var presetRow = new FlowLayoutPanel
        {
            AutoSize = true,
            AutoSizeMode = AutoSizeMode.GrowAndShrink,
            WrapContents = true,
            Margin = new Padding(0, 4, 0, 8)
        };
        foreach (var preset in SaveCatalog.AreaConditionPresets)
        {
            var capturedPreset = preset;
            var button = new ThemedButton
            {
                Text = preset.Name,
                AccessibleName = $"Apply {preset.Name} preset to area conditions",
                AutoSize = true,
                MinimumSize = new Size(0, 26),
                Margin = new Padding(0, 3, 6, 3),
                UseVisualStyleBackColor = true
            };
            button.Click += (_, _) => ApplyAreaConditionPreset(capturedPreset);
            presetRow.Controls.Add(button);
        }
        _areaConditionsBody.Controls.Add(presetRow);

        for (var index = 0; index < SaveCatalog.AreaConditionBytes.Count; index += 1)
        {
            _areaConditionsBody.Controls.Add(BuildAreaConditionCard(SaveCatalog.AreaConditionBytes[index]));
        }
        _areaConditionsBody.Controls.Add(new Label
        {
            Text = "Safe-areas preset uses the corrected values from RUNBOOK 5.23: Doradol ($10A0 bit 0x40), Iron Rock ($10A6 bit 0x20) and Kant Isle ($10A7 bit 0x10) are left clear because those bits dispatch to broken or hidden behavior.",
            AutoSize = true,
            ForeColor = SystemColors.GrayText,
            MaximumSize = new Size(920, 0),
            Margin = new Padding(4, 4, 4, 4)
        });
        content.Controls.Add(_areaConditionsBody);
        UpdateAreaConditionsFoldButton();
        UpdateAreaConditionSummary();
    }

    private void ToggleAreaConditionsFold()
    {
        _areaConditionsBody.Visible = !_areaConditionsBody.Visible;
        UpdateAreaConditionsFoldButton();
        _areaConditionsGroup.PerformLayout();
        if (_areaConditionsGroup.Parent is { } parent)
        {
            parent.PerformLayout();
            if (_areaConditionsBody.Visible)
            {
                FitWrappingContent(parent);
            }
        }
    }

    private void UpdateAreaConditionsFoldButton()
    {
        var expanded = _areaConditionsBody.Visible;
        _areaFoldToggle.Text = expanded ? "Hide" : "Show";
        _areaFoldToggle.AccessibleName = expanded
            ? "Hide location and area unlock bits"
            : "Show location and area unlock bits";
    }

    private void UpdateAreaConditionSummary()
    {
        var warningCount = 0;
        for (var index = 0; index < SaveLayout.AreaConditionCount; index += 1)
        {
            var value = index < _areaConditionInputs.Length ? (byte)_areaConditionInputs[index].Value : (byte)0;
            warningCount += SaveCatalog.AreaConditionWarnings(index, value).Count;
        }
        _areaWarningSummary.Text = warningCount == 1
            ? "1 broken bit enabled"
            : $"{warningCount} broken bits enabled";
        _areaWarningSummary.Visible = warningCount > 0;
        _areaSafeSummary.Visible = warningCount == 0;
    }

    private GroupBox BuildAreaConditionCard(AreaConditionByteInfo definition)
    {
        var card = new ThemedGroupBox
        {
            Text = definition.Name,
            AutoSize = true,
            AutoSizeMode = AutoSizeMode.GrowAndShrink,
            Padding = new Padding(7, 5, 7, 6),
            Margin = new Padding(0, 0, 0, 6)
        };
        var content = CreateCardContent(
            card,
            $"0x{definition.Wram:X4} · slot+0x{definition.Offset:X4} · country ids {definition.Ids} · low nibble = odd id, high nibble = even id");
        var header = new FlowLayoutPanel
        {
            AutoSize = true,
            AutoSizeMode = AutoSizeMode.GrowAndShrink,
            WrapContents = true,
            Margin = new Padding(0, 0, 0, 4)
        };
        header.Controls.Add(new Label
        {
            Text = "Byte (0-255)",
            AutoSize = true,
            Margin = new Padding(4, 6, 4, 0)
        });
        var input = _areaConditionInputs[definition.Index];
        var byteIndex = definition.Index;
        input.AccessibleName = $"Area condition byte 0x{definition.Wram:X4}";
        input.Width = 70;
        input.Margin = new Padding(4, 3, 4, 3);
        input.ValueChanged += (_, _) => AreaConditionInputValueChanged(byteIndex);
        header.Controls.Add(input);
        content.Controls.Add(header);

        var checks = new CheckBox[definition.Bits.Count];
        _areaConditionChecks[definition.Index] = checks;
        var grid = new TableLayoutPanel
        {
            AutoSize = true,
            AutoSizeMode = AutoSizeMode.GrowAndShrink,
            ColumnCount = 2,
            RowCount = 4,
            Padding = new Padding(2)
        };
        grid.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
        grid.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
        for (var bitPosition = 0; bitPosition < definition.Bits.Count; bitPosition += 1)
        {
            var bitDefinition = definition.Bits[bitPosition];
            var flag = bitDefinition.Broken ? " (broken)" : bitDefinition.Empty ? " (empty)" : string.Empty;
            var checkbox = new CheckBox
            {
                Text = $"0x{bitDefinition.Mask:X2} {bitDefinition.Name}{flag}",
                AccessibleName = $"0x{definition.Wram:X4} bit {bitDefinition.Bit} (0x{bitDefinition.Mask:X2}): {bitDefinition.Name}",
                AutoSize = true,
                Margin = new Padding(4, 2, 12, 2)
            };
            if (bitDefinition.Broken)
            {
                checkbox.ForeColor = Color.DarkRed;
            }
            else if (bitDefinition.Empty)
            {
                checkbox.ForeColor = SystemColors.GrayText;
            }
            checkbox.CheckedChanged += (_, _) => AreaConditionBitChanged(byteIndex);
            checks[bitPosition] = checkbox;
            grid.Controls.Add(checkbox, bitPosition % 2, bitPosition / 2);
        }
        content.Controls.Add(grid);

        var warning = new Label
        {
            AutoSize = true,
            ForeColor = Color.DarkRed,
            MaximumSize = new Size(880, 0),
            Margin = new Padding(4, 4, 4, 0),
            Visible = false,
            AccessibleName = $"Area condition 0x{definition.Wram:X4} warnings"
        };
        _areaConditionWarnings[definition.Index] = warning;
        content.Controls.Add(warning);
        return card;
    }

    private void RefreshWorldBitsControls(SlotModel model)
    {
        _regionWordInput.Value = model.World.RegionUnlocked;
        UpdateRegionBitDisplay(model.World.RegionUnlocked);
        for (var index = 0; index < SaveLayout.AreaConditionCount; index += 1)
        {
            var value = index < model.World.AreaConditions.Length ? model.World.AreaConditions[index] : (byte)0;
            _areaConditionInputs[index].Value = value;
            UpdateAreaConditionDisplay(index, value);
        }
        UpdateAreaConditionSummary();
    }

    private void UpdateRegionBitDisplay(ushort word)
    {
        WithUpdating(() =>
        {
            for (var index = 0; index < _regionBitChecks.Length; index += 1)
            {
                _regionBitChecks[index].Checked = (word & SaveCatalog.RegionUnlockBits[index].Mask) != 0;
            }
        });
        _regionSummaryLabel.Text = $"Unlocked: {SaveCatalog.RegionUnlockNamesText(word)}";
    }

    private void UpdateAreaConditionDisplay(int index, byte value)
    {
        var definition = SaveCatalog.AreaConditionBytes[index];
        var checks = _areaConditionChecks[index];
        WithUpdating(() =>
        {
            for (var bit = 0; bit < definition.Bits.Count; bit += 1)
            {
                checks[bit].Checked = (value & definition.Bits[bit].Mask) != 0;
            }
        });
        var warnings = SaveCatalog.AreaConditionWarnings(index, value);
        var warningLabel = _areaConditionWarnings[index];
        if (warnings.Count == 0)
        {
            warningLabel.Text = string.Empty;
            warningLabel.Visible = false;
        }
        else
        {
            warningLabel.Text = string.Join(
                Environment.NewLine,
                warnings.Select(entry => $"{entry.Name}: {entry.Warning}"));
            warningLabel.Visible = true;
        }
    }

    private void RegionWordValueChanged(object? sender, EventArgs e)
    {
        if (_updatingControls)
        {
            return;
        }
        var word = (ushort)_regionWordInput.Value;
        UpdateRegionBitDisplay(word);
        ApplyWorldBitsChange();
    }

    private void RegionBitCheckChanged()
    {
        if (_updatingControls)
        {
            return;
        }
        var word = 0;
        for (var index = 0; index < _regionBitChecks.Length; index += 1)
        {
            if (_regionBitChecks[index].Checked)
            {
                word |= SaveCatalog.RegionUnlockBits[index].Mask;
            }
        }
        WithUpdating(() => _regionWordInput.Value = word);
        UpdateRegionBitDisplay((ushort)word);
        ApplyWorldBitsChange();
    }

    private void ApplyRegionPreset(ushort value)
    {
        WithUpdating(() => _regionWordInput.Value = value);
        UpdateRegionBitDisplay(value);
        ApplyWorldBitsChange();
    }

    private void AreaConditionInputValueChanged(int index)
    {
        if (_updatingControls)
        {
            return;
        }
        var value = (byte)_areaConditionInputs[index].Value;
        UpdateAreaConditionDisplay(index, value);
        UpdateAreaConditionSummary();
        ApplyWorldBitsChange();
    }

    private void AreaConditionBitChanged(int index)
    {
        if (_updatingControls)
        {
            return;
        }
        var definition = SaveCatalog.AreaConditionBytes[index];
        var checks = _areaConditionChecks[index];
        var value = 0;
        for (var bit = 0; bit < definition.Bits.Count; bit += 1)
        {
            if (checks[bit].Checked)
            {
                value |= definition.Bits[bit].Mask;
            }
        }
        WithUpdating(() => _areaConditionInputs[index].Value = value);
        UpdateAreaConditionDisplay(index, (byte)value);
        UpdateAreaConditionSummary();
        ApplyWorldBitsChange();
    }

    private void ApplyAreaConditionPreset(AreaConditionPresetInfo preset)
    {
        if (preset.Values.Count != SaveLayout.AreaConditionCount)
        {
            return;
        }
        WithUpdating(() =>
        {
            for (var index = 0; index < SaveLayout.AreaConditionCount; index += 1)
            {
                _areaConditionInputs[index].Value = preset.Values[index];
            }
        });
        for (var index = 0; index < SaveLayout.AreaConditionCount; index += 1)
        {
            UpdateAreaConditionDisplay(index, preset.Values[index]);
        }
        UpdateAreaConditionSummary();
        ApplyWorldBitsChange();
    }

    private void ApplyWorldBitsChange()
    {
        ApplyInputsToModel();
        UpdateUiState();
    }

    private void BuildPartyTab()
    {
        var scroll = CreateTabScrollPanel();
        var top = new FlowLayoutPanel
        {
            AutoSize = true,
            AutoSizeMode = AutoSizeMode.GrowAndShrink,
            WrapContents = false,
            Margin = new Padding(0, 0, 0, 8)
        };
        top.Controls.Add(new Label
        {
            Text = "Editing member:",
            AutoSize = true,
            Margin = new Padding(4, 7, 6, 0)
        });
        _partyMemberSelector.AccessibleName = "Party member selector";
        _partyMemberSelector.Margin = new Padding(4, 3, 10, 3);
        _partyMemberSelector.SelectedIndexChanged += PartyMemberSelectorChanged;
        top.Controls.Add(_partyMemberSelector);
        _partyActiveNote.AutoSize = true;
        _partyActiveNote.ForeColor = SystemColors.GrayText;
        _partyActiveNote.Margin = new Padding(4, 7, 4, 0);
        top.Controls.Add(_partyActiveNote);
        scroll.Controls.Add(top);
        BuildPartyMemberGroup();
        scroll.Controls.Add(_partyMemberGroup);
        _partyTab.Controls.Add(scroll);
    }

    private void BuildPartyMemberGroup()
    {
        _partyMemberGroup.AutoSize = true;
        _partyMemberGroup.AutoSizeMode = AutoSizeMode.GrowAndShrink;
        _partyMemberGroup.Padding = new Padding(8, 6, 8, 7);
        _partyMemberGroup.Margin = new Padding(0);
        var content = new FlowLayoutPanel
        {
            FlowDirection = FlowDirection.TopDown,
            WrapContents = false,
            AutoSize = true,
            AutoSizeMode = AutoSizeMode.GrowAndShrink,
            Margin = new Padding(0),
            Padding = new Padding(0)
        };

        var identity = CreateSection("Character identity");
        var identityContent = CreateCardContent(identity, "record +0x08");
        var identityRow = new FlowLayoutPanel
        {
            AutoSize = true,
            AutoSizeMode = AutoSizeMode.GrowAndShrink,
            WrapContents = true,
            Margin = new Padding(0)
        };
        identityRow.Controls.Add(new Label
        {
            Text = "Character ID (0-59)",
            AutoSize = true,
            Margin = new Padding(4, 6, 4, 3)
        });
        _partyCharacterId.AccessibleName = "Selected party member Character ID";
        _partyCharacterId.Margin = new Padding(4, 3, 8, 3);
        _partyCharacterId.SelectedIndexChanged += InputValueChanged;
        identityRow.Controls.Add(_partyCharacterId);
        _partyCharacterInfo.AutoSize = true;
        _partyCharacterInfo.ForeColor = SystemColors.GrayText;
        _partyCharacterInfo.Margin = new Padding(4, 7, 4, 0);
        identityRow.Controls.Add(_partyCharacterInfo);
        identityContent.Controls.Add(identityRow);
        content.Controls.Add(identity);

        var nameSection = CreateSection("Name codes");
        var nameContent = CreateCardContent(nameSection, "record +0x00..+0x07");
        var nameFields = new (string Label, Control Control)[SaveLayout.NameLength];
        for (var index = 0; index < SaveLayout.NameLength; index += 1)
        {
            var input = _partyNameCodes[index];
            input.Width = 62;
            input.AccessibleName = $"Name code {index + 1}";
            input.ValueChanged += InputValueChanged;
            nameFields[index] = ($"Name {index + 1}", input);
        }
        nameContent.Controls.Add(CreateFieldTable(4, nameFields));
        var previewRow = new FlowLayoutPanel
        {
            AutoSize = true,
            WrapContents = false,
            Margin = new Padding(0, 4, 0, 0)
        };
        previewRow.Controls.Add(new Label
        {
            Text = "Decoded JP preview:",
            AutoSize = true,
            Margin = new Padding(4, 4, 8, 0)
        });
        _partyNamePreview.AutoSize = true;
        _partyNamePreview.Margin = new Padding(4, 4, 4, 0);
        previewRow.Controls.Add(_partyNamePreview);
        nameContent.Controls.Add(previewRow);
        content.Controls.Add(nameSection);

        var vitals = CreateSection("Vitals");
        var vitalsContent = CreateCardContent(vitals, "record +0x0C..+0x0F, +0x4A..+0x4B");
        WireInput(_partyHp, "HP", 84);
        WireInput(_partyMaxHp, "Max HP", 84);
        WireInput(_partyWp, "WP", 84);
        WireInput(_partyMaxWp, "Max WP", 84);
        vitalsContent.Controls.Add(CreateFieldTable(
            4,
            ("HP (0-65535)", _partyHp),
            ("Max HP (0-65535)", _partyMaxHp),
            ("WP (0-255)", _partyWp),
            ("Max WP (0-255)", _partyMaxWp)));
        content.Controls.Add(vitals);

        var stats = CreateSection("Stats");
        var statsContent = CreateCardContent(stats, "record +0x14..+0x1B");
        var statFields = new (string Label, Control Control)[SaveLayout.StatsCount];
        for (var index = 0; index < SaveLayout.StatsCount; index += 1)
        {
            var label = SaveCatalog.StatLabels[index];
            WireInput(_partyStats[index], label, 90);
            statFields[index] = (label, _partyStats[index]);
        }
        statsContent.Controls.Add(CreateFieldTable(2, statFields));
        content.Controls.Add(stats);

        var armor = CreateSection("Armor");
        var armorContent = CreateCardContent(armor, "seven item/auxiliary pairs · record +0x2C..+0x38");
        var armorLayout = new TableLayoutPanel
        {
            AutoSize = true,
            AutoSizeMode = AutoSizeMode.GrowAndShrink,
            ColumnCount = 3,
            RowCount = SaveLayout.ArmorCount + 1,
            Padding = new Padding(2)
        };
        armorLayout.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
        armorLayout.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
        armorLayout.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
        AddTableHeader(armorLayout, 0, 0, "Armor slot");
        AddTableHeader(armorLayout, 1, 0, "Item");
        AddTableHeader(armorLayout, 2, 0, "Auxiliary byte (0-255)");
        for (var index = 0; index < SaveLayout.ArmorCount; index += 1)
        {
            var label = SaveCatalog.ArmorLabels[index];
            armorLayout.Controls.Add(new Label
            {
                Text = label,
                AutoSize = true,
                Margin = new Padding(4, 7, 8, 3)
            }, 0, index + 1);
            var combo = _partyArmor[index];
            combo.SetAccessibleLabels($"{label} armor item");
            combo.Margin = new Padding(4, 3, 8, 3);
            combo.SelectedItemChanged += InputValueChanged;
            armorLayout.Controls.Add(combo, 1, index + 1);
            WireInput(_partyArmorAux[index], $"{label} armor auxiliary byte", 90);
            _partyArmorAux[index].Margin = new Padding(4, 3, 4, 3);
            armorLayout.Controls.Add(_partyArmorAux[index], 2, index + 1);
        }
        armorContent.Controls.Add(armorLayout);
        content.Controls.Add(armor);

        var weapons = CreateSection("Weapons");
        var weaponsContent = CreateCardContent(weapons, "eight ID/uses pairs · record +0x3A..+0x49");
        var weaponLayout = new TableLayoutPanel
        {
            AutoSize = true,
            AutoSizeMode = AutoSizeMode.GrowAndShrink,
            ColumnCount = 3,
            RowCount = SaveLayout.WeaponCount + 1,
            Padding = new Padding(2)
        };
        weaponLayout.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
        weaponLayout.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
        weaponLayout.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
        AddTableHeader(weaponLayout, 0, 0, "Slot");
        AddTableHeader(weaponLayout, 1, 0, "Weapon item");
        AddTableHeader(weaponLayout, 2, 0, "Uses / level (0-255)");
        for (var index = 0; index < SaveLayout.WeaponCount; index += 1)
        {
            weaponLayout.Controls.Add(new Label
            {
                Text = $"Weapon {index + 1}",
                AutoSize = true,
                Margin = new Padding(4, 7, 8, 3)
            }, 0, index + 1);
            var combo = _partyWeaponIds[index];
            combo.SetAccessibleLabels($"Weapon {index + 1} item");
            combo.Margin = new Padding(4, 3, 8, 3);
            combo.SelectedItemChanged += InputValueChanged;
            weaponLayout.Controls.Add(combo, 1, index + 1);
            WireInput(_partyWeaponUses[index], $"Weapon {index + 1} uses", 90);
            _partyWeaponUses[index].Margin = new Padding(4, 3, 4, 3);
            weaponLayout.Controls.Add(_partyWeaponUses[index], 2, index + 1);
        }
        weaponsContent.Controls.Add(weaponLayout);
        content.Controls.Add(weapons);

        var packed = CreateSection("Additional packed fields");
        var packedContent = CreateCardContent(packed);
        var packedHeader = new FlowLayoutPanel
        {
            AutoSize = true,
            AutoSizeMode = AutoSizeMode.GrowAndShrink,
            WrapContents = true,
            Margin = new Padding(0, 0, 0, 2)
        };
        _partyAdvancedToggle.AutoSize = true;
        _partyAdvancedToggle.MinimumSize = new Size(72, 26);
        _partyAdvancedToggle.Margin = new Padding(2, 0, 8, 0);
        _partyAdvancedToggle.UseVisualStyleBackColor = true;
        _partyAdvancedToggle.Click += (_, _) => TogglePartyAdvancedFold();
        packedHeader.Controls.Add(_partyAdvancedToggle);
        packedHeader.Controls.Add(new Label
        {
            Text = "advanced · raw packed record bytes kept alongside the visible stats",
            AutoSize = true,
            ForeColor = SystemColors.GrayText,
            Margin = new Padding(4, 6, 4, 0)
        });
        packedContent.Controls.Add(packedHeader);
        _partyAdvancedBody.FlowDirection = FlowDirection.TopDown;
        _partyAdvancedBody.WrapContents = false;
        _partyAdvancedBody.AutoSize = true;
        _partyAdvancedBody.AutoSizeMode = AutoSizeMode.GrowAndShrink;
        _partyAdvancedBody.Margin = new Padding(0);
        _partyAdvancedBody.Padding = new Padding(0);
        _partyAdvancedBody.Visible = false;
        WireInput(_partySexHand, "Sex/hand byte", 90);
        WireInput(_partyStatusWord, "Status word", 90);
        WireInput(_partyReservedWord, "Reserved word", 90);
        WireInput(_partyStateGate, "State gate word", 90);
        WireInput(_partyArmorLead, "Armor lead byte", 90);
        _partyAdvancedBody.Controls.Add(CreateFieldTable(
            2,
            ("Sex/hand byte (0-255)", _partySexHand),
            ("Status word (0-65535)", _partyStatusWord),
            ("Reserved word (0-65535)", _partyReservedWord),
            ("State gate word (0-65535)", _partyStateGate),
            ("Armor lead byte (0-255)", _partyArmorLead)));
        packedContent.Controls.Add(_partyAdvancedBody);
        content.Controls.Add(packed);
        UpdatePartyAdvancedFoldButton();

        _partyMemberGroup.Controls.Add(content);
    }

    private void TogglePartyAdvancedFold()
    {
        _partyAdvancedBody.Visible = !_partyAdvancedBody.Visible;
        UpdatePartyAdvancedFoldButton();
        _partyMemberGroup.PerformLayout();
        if (_partyMemberGroup.Parent is { } parent)
        {
            parent.PerformLayout();
            if (_partyAdvancedBody.Visible)
            {
                FitWrappingContent(parent);
            }
        }
    }

    private void UpdatePartyAdvancedFoldButton()
    {
        var expanded = _partyAdvancedBody.Visible;
        _partyAdvancedToggle.Text = expanded ? "Hide" : "Show";
        _partyAdvancedToggle.AccessibleName = expanded
            ? "Hide additional packed fields"
            : "Show additional packed fields";
    }

    private void BuildMagicTab()
    {
        var scroll = CreateTabScrollPanel();
        var top = new FlowLayoutPanel
        {
            AutoSize = true,
            AutoSizeMode = AutoSizeMode.GrowAndShrink,
            WrapContents = false,
            Margin = new Padding(0, 0, 0, 6)
        };
        top.Controls.Add(new Label
        {
            Text = "Editing member:",
            AutoSize = true,
            Margin = new Padding(4, 7, 6, 0)
        });
        _magicMemberSelector.AccessibleName = "Magic member selector";
        _magicMemberSelector.Margin = new Padding(4, 3, 10, 3);
        _magicMemberSelector.SelectedIndexChanged += MagicMemberSelectorChanged;
        top.Controls.Add(_magicMemberSelector);
        scroll.Controls.Add(top);
        scroll.Controls.Add(new Label
        {
            Text = "Five packed columns at record +0x1C..+0x2A: active element, current, max, and spell mask per column. Bit 7 of the current byte selects the second element in the pair. Each column stores one active element; mask checkboxes use the verified order bit i = the i-th spell of the active element in name-table order.",
            AutoSize = true,
            MaximumSize = new Size(920, 0),
            ForeColor = SystemColors.GrayText,
            Margin = new Padding(4, 0, 4, 8)
        });
        _magicColumns.ColumnsChanged += InputValueChanged;
        scroll.Controls.Add(_magicColumns);
        _magicTab.Controls.Add(scroll);
    }

    private void BuildInventoryTab()
    {
        var scroll = CreateTabScrollPanel();
        scroll.Controls.Add(new Label
        {
            Text = "62 two-byte slots at slot+0x81D..0x898: item ID then quantity. Item ID 255 (0xFF) is the empty marker. Inventory slots are static; the game skips empty entries when drawing.",
            AutoSize = true,
            MaximumSize = new Size(920, 0),
            ForeColor = SystemColors.GrayText,
            Margin = new Padding(4, 0, 4, 8)
        });
        var layout = new TableLayoutPanel
        {
            AutoSize = true,
            AutoSizeMode = AutoSizeMode.GrowAndShrink,
            ColumnCount = 4,
            RowCount = SaveLayout.InventorySlots + 1,
            Padding = new Padding(2)
        };
        for (var column = 0; column < 4; column += 1)
        {
            layout.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
        }
        AddTableHeader(layout, 0, 0, "Slot");
        AddTableHeader(layout, 1, 0, "Slot offset");
        AddTableHeader(layout, 2, 0, "Item");
        AddTableHeader(layout, 3, 0, "Qty (0-255)");
        for (var index = 0; index < SaveLayout.InventorySlots; index += 1)
        {
            var row = index + 1;
            layout.Controls.Add(new Label
            {
                Text = $"{index + 1}",
                AutoSize = true,
                Margin = new Padding(4, 21, 8, 3)
            }, 0, row);
            layout.Controls.Add(new Label
            {
                Text = $"0x{SaveLayout.InventoryOffset + index * 2:X4}",
                AutoSize = true,
                ForeColor = SystemColors.GrayText,
                Margin = new Padding(4, 21, 10, 3)
            }, 1, row);
            var picker = _inventoryPickers[index];
            picker.SetAccessibleLabels($"Inventory slot {index + 1} item");
            picker.Margin = new Padding(4, 3, 8, 3);
            picker.SelectedItemChanged += InputValueChanged;
            layout.Controls.Add(picker, 2, row);
            var qty = _inventoryQty[index];
            WireInput(qty, $"Inventory slot {index + 1} quantity", 70);
            qty.Margin = new Padding(4, 18, 4, 3);
            layout.Controls.Add(qty, 3, row);
        }
        scroll.Controls.Add(layout);
        _inventoryTab.Controls.Add(scroll);
    }

    private void BuildTemplatesTab()
    {
        var scroll = CreateTabScrollPanel();
        scroll.Controls.Add(new Label
        {
            Text = "The 23 saved character-template bodies at slot+0x1C8..0x7E3, one 0x44-byte body per template id 0..22 (packed record bytes +0x08..+0x4B, without the name span). These are each character's out-of-party state in the save; names come from the 60-slot character table. Select a template in the roster to patch that body; edits mark the slot dirty and are written only with Save changes.",
            AutoSize = true,
            MaximumSize = new Size(920, 0),
            ForeColor = SystemColors.GrayText,
            Margin = new Padding(4, 0, 4, 8)
        });
        BuildTemplateCopyGroup();
        scroll.Controls.Add(_templateCopyGroup);
        BuildTemplateRosterList();
        scroll.Controls.Add(_templateRoster);
        BuildTemplateEditorGroup();
        scroll.Controls.Add(_templateGroup);
        scroll.ClientSizeChanged += (_, _) => FitTemplateRoster(scroll);
        _templatesTab.Controls.Add(scroll);
    }

    private void FitTemplateRoster(FlowLayoutPanel scroll)
    {
        if (scroll.ClientSize.Width <= 0)
        {
            return;
        }
        var width = Math.Max(
            420,
            scroll.ClientSize.Width - scroll.Padding.Horizontal - SystemInformation.VerticalScrollBarWidth - 16);
        if (_templateRoster.Width != width)
        {
            _templateRoster.Width = width;
            scroll.PerformLayout();
        }
    }

    private void BuildTemplateCopyGroup()
    {
        _templateCopyGroup.Text = "Copy template body to a party member";
        _templateCopyGroup.AutoSize = true;
        _templateCopyGroup.AutoSizeMode = AutoSizeMode.GrowAndShrink;
        _templateCopyGroup.Padding = new Padding(8, 6, 8, 7);
        _templateCopyGroup.Margin = new Padding(0, 0, 0, 7);
        var layout = new FlowLayoutPanel
        {
            FlowDirection = FlowDirection.TopDown,
            WrapContents = false,
            AutoSize = true,
            AutoSizeMode = AutoSizeMode.GrowAndShrink,
            Margin = new Padding(0),
            Padding = new Padding(0)
        };
        var fields = new TableLayoutPanel
        {
            AutoSize = true,
            AutoSizeMode = AutoSizeMode.GrowAndShrink,
            ColumnCount = 2,
            RowCount = 2,
            Padding = new Padding(2)
        };
        fields.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
        fields.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
        _templateCopySource.AccessibleName = "Copy template source";
        _templateCopyTarget.AccessibleName = "Copy template target";
        AddFieldRow(fields, 0, "Copy from template", _templateCopySource);
        AddFieldRow(fields, 1, "To party member", _templateCopyTarget);
        layout.Controls.Add(fields);
        ConfigureButton(_templateCopyButton, "Copy template body", 150);
        _templateCopyButton.AccessibleName = "Copy template body to party member";
        _templateCopyButton.Margin = new Padding(4, 4, 0, 4);
        _templateCopyButton.Click += (_, _) => CopyTemplateBodyFromUi();
        layout.Controls.Add(_templateCopyButton);
        layout.Controls.Add(new Label
        {
            Text = "Copies the modeled 0x44-byte template body (character ID, sex/hand, status words, HP/WP, stats, magic columns, armor, and weapons) into the chosen party record. Template bodies do not store the 8-byte name span, so the target keeps its existing name codes; its formation cell and the active member count are unchanged. Edit the target name in the Party tab if needed.",
            AutoSize = true,
            MaximumSize = new Size(880, 0),
            ForeColor = SystemColors.GrayText,
            Margin = new Padding(4, 4, 4, 0)
        });
        _templateCopyGroup.Controls.Add(layout);
    }

    private void BuildTemplateRosterList()
    {
        _templateRoster.AccessibleName = "Template roster";
        _templateRoster.View = View.Details;
        _templateRoster.FullRowSelect = true;
        _templateRoster.MultiSelect = false;
        _templateRoster.HideSelection = false;
        _templateRoster.HeaderStyle = ColumnHeaderStyle.Nonclickable;
        _templateRoster.Width = 900;
        _templateRoster.Height = 230;
        _templateRoster.Margin = new Padding(2, 0, 2, 8);
        _templateRoster.Columns.Add("Template", 74);
        _templateRoster.Columns.Add("Character", 170);
        _templateRoster.Columns.Add("ID", 50);
        _templateRoster.Columns.Add("Role", 110);
        _templateRoster.Columns.Add("HP / Max", 95);
        _templateRoster.Columns.Add("WP / Max", 85);
        _templateRoster.Columns.Add("Offset", 100);
        for (var index = 0; index < SaveLayout.TemplateCount; index += 1)
        {
            var item = new ListViewItem($"Template {index + 1}");
            for (var subItem = 0; subItem < 6; subItem += 1)
            {
                item.SubItems.Add(string.Empty);
            }
            _templateRoster.Items.Add(item);
        }
        _templateRoster.SelectedIndexChanged += TemplateRosterSelectionChanged;
    }

    private void BuildTemplateEditorGroup()
    {
        _templateGroup.AutoSize = true;
        _templateGroup.AutoSizeMode = AutoSizeMode.GrowAndShrink;
        _templateGroup.Padding = new Padding(8, 6, 8, 7);
        _templateGroup.Margin = new Padding(0);
        var content = new FlowLayoutPanel
        {
            FlowDirection = FlowDirection.TopDown,
            WrapContents = false,
            AutoSize = true,
            AutoSizeMode = AutoSizeMode.GrowAndShrink,
            Margin = new Padding(0),
            Padding = new Padding(0)
        };
        _templateOffsetCaption.AutoSize = true;
        _templateOffsetCaption.ForeColor = SystemColors.GrayText;
        _templateOffsetCaption.MaximumSize = new Size(920, 0);
        _templateOffsetCaption.Margin = new Padding(4, 0, 4, 5);
        content.Controls.Add(_templateOffsetCaption);

        var identity = CreateSection("Identity and record words");
        var identityContent = CreateCardContent(identity, "body +0x00..+0x0B, +0x23");
        var identityRow = new FlowLayoutPanel
        {
            AutoSize = true,
            AutoSizeMode = AutoSizeMode.GrowAndShrink,
            WrapContents = true,
            Margin = new Padding(0)
        };
        identityRow.Controls.Add(new Label
        {
            Text = "Character ID (0-59)",
            AutoSize = true,
            Margin = new Padding(4, 6, 4, 3)
        });
        _templateCharacterId.AccessibleName = "Selected template character ID";
        _templateCharacterId.DropDownWidth = 460;
        _templateCharacterId.Margin = new Padding(4, 3, 8, 3);
        _templateCharacterId.SelectedIndexChanged += InputValueChanged;
        identityRow.Controls.Add(_templateCharacterId);
        _templateCharacterInfo.AutoSize = true;
        _templateCharacterInfo.ForeColor = SystemColors.GrayText;
        _templateCharacterInfo.Margin = new Padding(4, 7, 4, 0);
        identityRow.Controls.Add(_templateCharacterInfo);
        identityContent.Controls.Add(identityRow);
        identityContent.Controls.Add(new Label
        {
            Text = "Template bodies store no name bytes; the in-game name is rebuilt from the ROM name table for the character ID.",
            AutoSize = true,
            ForeColor = SystemColors.GrayText,
            Margin = new Padding(4, 4, 4, 4)
        });
        WireInput(_templateSexHand, "Template sex/hand byte", 90);
        WireInput(_templateStatusWord, "Template status word", 90);
        WireInput(_templateReservedWord, "Template reserved word", 90);
        WireInput(_templateStateGate, "Template state gate word", 90);
        WireInput(_templateArmorLead, "Template armor lead byte", 90);
        identityContent.Controls.Add(CreateFieldTable(
            2,
            ("Sex/hand byte (0-255)", _templateSexHand),
            ("Status word (0-65535)", _templateStatusWord),
            ("Reserved word (0-65535)", _templateReservedWord),
            ("State gate word (0-65535)", _templateStateGate),
            ("Armor lead byte (0-255)", _templateArmorLead)));
        content.Controls.Add(identity);

        var vitals = CreateSection("Vitals");
        var vitalsContent = CreateCardContent(vitals, "body +0x04..+0x07, +0x42..+0x43");
        WireInput(_templateHp, "Template HP", 84);
        WireInput(_templateMaxHp, "Template max HP", 84);
        WireInput(_templateWp, "Template WP", 84);
        WireInput(_templateMaxWp, "Template max WP", 84);
        vitalsContent.Controls.Add(CreateFieldTable(
            4,
            ("HP (0-65535)", _templateHp),
            ("Max HP (0-65535)", _templateMaxHp),
            ("WP (0-255)", _templateWp),
            ("Max WP (0-255)", _templateMaxWp)));
        content.Controls.Add(vitals);

        var stats = CreateSection("Attributes");
        var statsContent = CreateCardContent(stats, "body +0x0C..+0x13");
        var statFields = new (string Label, Control Control)[SaveLayout.StatsCount];
        for (var index = 0; index < SaveLayout.StatsCount; index += 1)
        {
            var label = SaveCatalog.StatLabels[index];
            WireInput(_templateStats[index], $"Template {label}", 90);
            statFields[index] = (label, _templateStats[index]);
        }
        statsContent.Controls.Add(CreateFieldTable(2, statFields));
        content.Controls.Add(stats);

        var magic = CreateSection("Magic columns");
        var magicContent = CreateCardContent(magic, "body +0x14..+0x22");
        magicContent.Controls.Add(new Label
        {
            Text = "Bit 7 of the current byte selects the second element in the pair. Each column stores one active element; mask checkboxes use the verified order bit i = the i-th spell of the active element in name-table order.",
            AutoSize = true,
            MaximumSize = new Size(900, 0),
            ForeColor = SystemColors.GrayText,
            Margin = new Padding(4, 0, 4, 8)
        });
        _templateMagic.ColumnsChanged += InputValueChanged;
        magicContent.Controls.Add(_templateMagic);
        content.Controls.Add(magic);

        var armor = CreateSection("Armor");
        var armorContent = CreateCardContent(armor, "seven item/auxiliary pairs · body +0x24..+0x31");
        var armorLayout = new TableLayoutPanel
        {
            AutoSize = true,
            AutoSizeMode = AutoSizeMode.GrowAndShrink,
            ColumnCount = 3,
            RowCount = SaveLayout.ArmorCount + 1,
            Padding = new Padding(2)
        };
        armorLayout.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
        armorLayout.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
        armorLayout.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
        AddTableHeader(armorLayout, 0, 0, "Armor slot");
        AddTableHeader(armorLayout, 1, 0, "Item");
        AddTableHeader(armorLayout, 2, 0, "Auxiliary byte (0-255)");
        for (var index = 0; index < SaveLayout.ArmorCount; index += 1)
        {
            var label = SaveCatalog.ArmorLabels[index];
            armorLayout.Controls.Add(new Label
            {
                Text = label,
                AutoSize = true,
                Margin = new Padding(4, 7, 8, 3)
            }, 0, index + 1);
            var picker = _templateArmor[index];
            picker.SetAccessibleLabels($"Template {label} armor item");
            picker.Margin = new Padding(4, 3, 8, 3);
            picker.SelectedItemChanged += InputValueChanged;
            armorLayout.Controls.Add(picker, 1, index + 1);
            WireInput(_templateArmorAux[index], $"Template {label} armor auxiliary byte", 90);
            _templateArmorAux[index].Margin = new Padding(4, 3, 4, 3);
            armorLayout.Controls.Add(_templateArmorAux[index], 2, index + 1);
        }
        armorContent.Controls.Add(armorLayout);
        content.Controls.Add(armor);

        var weapons = CreateSection("Weapons");
        var weaponsContent = CreateCardContent(weapons, "eight ID/uses pairs · body +0x32..+0x41");
        var weaponLayout = new TableLayoutPanel
        {
            AutoSize = true,
            AutoSizeMode = AutoSizeMode.GrowAndShrink,
            ColumnCount = 3,
            RowCount = SaveLayout.WeaponCount + 1,
            Padding = new Padding(2)
        };
        weaponLayout.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
        weaponLayout.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
        weaponLayout.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
        AddTableHeader(weaponLayout, 0, 0, "Slot");
        AddTableHeader(weaponLayout, 1, 0, "Weapon item");
        AddTableHeader(weaponLayout, 2, 0, "Uses / level (0-255)");
        for (var index = 0; index < SaveLayout.WeaponCount; index += 1)
        {
            weaponLayout.Controls.Add(new Label
            {
                Text = $"Weapon {index + 1}",
                AutoSize = true,
                Margin = new Padding(4, 7, 8, 3)
            }, 0, index + 1);
            var picker = _templateWeaponIds[index];
            picker.SetAccessibleLabels($"Template Weapon {index + 1} item");
            picker.Margin = new Padding(4, 3, 8, 3);
            picker.SelectedItemChanged += InputValueChanged;
            weaponLayout.Controls.Add(picker, 1, index + 1);
            WireInput(_templateWeaponUses[index], $"Template Weapon {index + 1} uses", 90);
            _templateWeaponUses[index].Margin = new Padding(4, 3, 4, 3);
            weaponLayout.Controls.Add(_templateWeaponUses[index], 2, index + 1);
        }
        weaponsContent.Controls.Add(weaponLayout);
        content.Controls.Add(weapons);

        _templateGroup.Controls.Add(content);
    }

    private void BuildRawBytesTab()
    {
        var layout = new TableLayoutPanel
        {
            Dock = DockStyle.Fill,
            ColumnCount = 1,
            RowCount = 5,
            Padding = new Padding(8)
        };
        layout.ClientSizeChanged += (_, _) => FitWrappingContent(layout);
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100F));
        layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 100F));

        _rawTitleLabel.AutoSize = true;
        _rawTitleLabel.AccessibleName = "Raw bytes title";
        _rawTitleLabel.Margin = new Padding(0, 0, 0, 4);
        layout.Controls.Add(_rawTitleLabel, 0, 0);

        _rawDescriptionLabel.AutoSize = true;
        _rawDescriptionLabel.MaximumSize = new Size(920, 0);
        _rawDescriptionLabel.ForeColor = SystemColors.GrayText;
        _rawDescriptionLabel.Margin = new Padding(0, 0, 0, 4);
        layout.Controls.Add(_rawDescriptionLabel, 0, 1);

        _rawSummaryLabel.AutoSize = true;
        _rawSummaryLabel.AccessibleName = "Raw bytes summary";
        _rawSummaryLabel.ForeColor = SystemColors.GrayText;
        _rawSummaryLabel.Margin = new Padding(0, 0, 0, 6);
        layout.Controls.Add(_rawSummaryLabel, 0, 2);

        _rawDirtyNote.AutoSize = true;
        _rawDirtyNote.AccessibleName = "Raw bytes dirty notice";
        _rawDirtyNote.MaximumSize = new Size(900, 0);
        _rawDirtyNote.BackColor = SystemColors.Info;
        _rawDirtyNote.ForeColor = SystemColors.InfoText;
        _rawDirtyNote.BorderStyle = BorderStyle.FixedSingle;
        _rawDirtyNote.Padding = new Padding(6, 4, 6, 4);
        _rawDirtyNote.Margin = new Padding(0, 0, 0, 6);
        _rawDirtyNote.Text = "Unsaved edits exist in this slot. These bytes show the last loaded or saved state; save or revert to refresh this inspector.";
        _rawDirtyNote.Visible = false;
        layout.Controls.Add(_rawDirtyNote, 0, 3);

        ConfigureRawGrid();
        layout.Controls.Add(_rawGrid, 0, 4);
        _rawTab.Controls.Add(layout);
    }

    private void ConfigureRawGrid()
    {
        _rawGrid.AccessibleName = "Raw bytes table";
        _rawGrid.Dock = DockStyle.Fill;
        _rawGrid.ReadOnly = true;
        _rawGrid.AllowUserToAddRows = false;
        _rawGrid.AllowUserToDeleteRows = false;
        _rawGrid.AllowUserToResizeRows = false;
        _rawGrid.AllowUserToOrderColumns = false;
        _rawGrid.RowHeadersVisible = false;
        _rawGrid.MultiSelect = false;
        _rawGrid.SelectionMode = DataGridViewSelectionMode.CellSelect;
        _rawGrid.AutoSizeRowsMode = DataGridViewAutoSizeRowsMode.AllCells;
        _rawGrid.ColumnHeadersHeightSizeMode = DataGridViewColumnHeadersHeightSizeMode.DisableResizing;
        _rawGrid.EnableHeadersVisualStyles = false;
        _rawGrid.BackgroundColor = SystemColors.Window;
        _rawGrid.BorderStyle = BorderStyle.FixedSingle;
        _rawGrid.ClipboardCopyMode = DataGridViewClipboardCopyMode.EnableWithoutHeaderText;
        _rawGrid.DefaultCellStyle.WrapMode = DataGridViewTriState.True;

        var offsetColumn = new DataGridViewTextBoxColumn
        {
            HeaderText = "Slot offset",
            Width = 150,
            ReadOnly = true,
            SortMode = DataGridViewColumnSortMode.NotSortable,
            DefaultCellStyle = new DataGridViewCellStyle
            {
                Font = _rawHexFont,
                WrapMode = DataGridViewTriState.False
            }
        };
        var lengthColumn = new DataGridViewTextBoxColumn
        {
            HeaderText = "Len",
            Width = 50,
            ReadOnly = true,
            SortMode = DataGridViewColumnSortMode.NotSortable,
            DefaultCellStyle = new DataGridViewCellStyle
            {
                Font = _rawHexFont,
                Alignment = DataGridViewContentAlignment.MiddleRight,
                WrapMode = DataGridViewTriState.False
            }
        };
        var hexColumn = new DataGridViewTextBoxColumn
        {
            HeaderText = "Raw bytes (hex)",
            Width = 400,
            ReadOnly = true,
            SortMode = DataGridViewColumnSortMode.NotSortable,
            DefaultCellStyle = new DataGridViewCellStyle
            {
                Font = _rawHexFont,
                WrapMode = DataGridViewTriState.False
            }
        };
        var annotationColumn = new DataGridViewTextBoxColumn
        {
            HeaderText = "Annotation",
            AutoSizeMode = DataGridViewAutoSizeColumnMode.Fill,
            ReadOnly = true,
            SortMode = DataGridViewColumnSortMode.NotSortable,
            DefaultCellStyle = new DataGridViewCellStyle { WrapMode = DataGridViewTriState.True }
        };
        _rawGrid.Columns.AddRange(new DataGridViewColumn[] { offsetColumn, lengthColumn, hexColumn, annotationColumn });
    }

    private void FillRawBytesTab()
    {
        var slot = _session.SelectedSlotInfo;
        if (!_session.CanEdit || slot is null)
        {
            _rawGrid.Rows.Clear();
            UpdateRawDirtyNote();
            return;
        }
        var raw = slot.RawBytes;
        _rawTitleLabel.Text = $"Raw bytes - slot {slot.Index} (read-only)";
        _rawDescriptionLabel.Text =
            "Read-only annotated hex view of the selected slot. " +
            $"Slot base file offset 0x{(slot.Index - 1) * SaveLayout.SlotSize:X4}. " +
            "Bytes reflect the slot as last loaded/saved; unsaved edits are not reflected until Save writes them.";
        var range = raw.Length > 0 ? $"0x0000..0x{raw.Length - 1:X4}" : "empty";
        _rawSummaryLabel.Text =
            $"{(slot.Checksum.Ok ? "Checksum OK" : "Checksum MISMATCH")} | " +
            $"stored 0x{slot.Checksum.Stored:X4} / computed 0x{slot.Checksum.Computed:X4} | " +
            $"{raw.Length} bytes ({range})";

        var previousMode = _rawGrid.AutoSizeRowsMode;
        _rawGrid.AutoSizeRowsMode = DataGridViewAutoSizeRowsMode.None;
        _rawGrid.SuspendLayout();
        try
        {
            _rawGrid.Rows.Clear();
            if (raw.Length != SaveLayout.SlotSize)
            {
                return;
            }
            var annotations = SaveRawInspector.Build(raw);
            foreach (var annotation in annotations)
            {
                for (var start = annotation.Offset; start < annotation.Offset + annotation.Length; start += 16)
                {
                    var end = Math.Min(annotation.Offset + annotation.Length, start + 16);
                    var length = end - start;
                    var offsetText = length == 1
                        ? $"0x{start:X4}"
                        : $"0x{start:X4}..0x{end - 1:X4}";
                    var hexBytes = string.Join(' ', raw.AsSpan(start, length).ToArray().Select(value => value.ToString("X2")));
                    var label = start > annotation.Offset ? $"{annotation.Label} (continued)" : annotation.Label;
                    var annotationText = string.IsNullOrEmpty(annotation.Detail)
                        ? label
                        : start == annotation.Offset
                            ? $"{label}{Environment.NewLine}{annotation.Detail}"
                            : label;
                    _rawGrid.Rows.Add(offsetText, length.ToString(), hexBytes, annotationText);
                }
            }
            _rawGrid.ClearSelection();
        }
        finally
        {
            _rawGrid.ResumeLayout();
            _rawGrid.AutoSizeRowsMode = previousMode;
        }
        UpdateRawDirtyNote();
    }

    private void UpdateRawDirtyNote()
    {
        _rawDirtyNote.Visible = _session.IsDirty;
    }

    private static FlowLayoutPanel CreateTabScrollPanel()
    {
        var panel = new FlowLayoutPanel
        {
            Dock = DockStyle.Fill,
            FlowDirection = FlowDirection.TopDown,
            WrapContents = false,
            AutoScroll = true,
            Padding = new Padding(8),
            Margin = new Padding(0)
        };
        panel.ClientSizeChanged += (_, _) => FitWrappingContent(panel);
        return panel;
    }

    private static GroupBox CreateSection(string title)
    {
        return new ThemedGroupBox
        {
            Text = title,
            AutoSize = true,
            AutoSizeMode = AutoSizeMode.GrowAndShrink,
            Padding = new Padding(8, 6, 8, 7),
            Margin = new Padding(0, 0, 0, 6)
        };
    }

    private static Label CreateCaption(string text)
    {
        return new Label
        {
            Text = text,
            AutoSize = true,
            ForeColor = SystemColors.GrayText,
            MaximumSize = new Size(920, 0),
            Margin = new Padding(4, 0, 4, 5)
        };
    }

    private static FlowLayoutPanel CreateCardContent(GroupBox card, string? caption = null)
    {
        var content = new FlowLayoutPanel
        {
            FlowDirection = FlowDirection.TopDown,
            WrapContents = false,
            AutoSize = true,
            AutoSizeMode = AutoSizeMode.GrowAndShrink,
            Margin = new Padding(0),
            Padding = new Padding(0)
        };
        if (!string.IsNullOrEmpty(caption))
        {
            content.Controls.Add(CreateCaption(caption));
        }
        card.Controls.Add(content);
        return content;
    }

    private static void FitAllWorkspacePagesCore(Control root)
    {
        FitWrappingContent(root);
    }

    private void FitAllWorkspacePages()
    {
        foreach (var page in _sectionPages)
        {
            FitAllWorkspacePagesCore(page);
        }
    }

    private static void FitWrappingContent(Control root)
    {
        if (root.IsDisposed || root.Width <= 0)
        {
            return;
        }
        var available = Math.Max(
            200,
            root.ClientSize.Width - root.Padding.Horizontal - SystemInformation.VerticalScrollBarWidth - 10);
        FitWrappingChildren(root, available);
    }

    private static void FitWrappingChildren(Control parent, int width)
    {
        foreach (Control child in parent.Controls)
        {
            var childWidth = Math.Max(140, width - child.Margin.Horizontal);
            if (child is Label label && label.AutoSize && label.MaximumSize.Width > 0)
            {
                var target = new Size(childWidth, 0);
                if (label.MaximumSize != target)
                {
                    label.MaximumSize = target;
                }
            }
            if (child is Panel or GroupBox)
            {
                var inner = childWidth - child.Padding.Horizontal;
                if (child is GroupBox)
                {
                    inner -= 6;
                }
                FitWrappingChildren(child, Math.Max(120, inner));
            }
        }
    }

    private static void AddTableHeader(TableLayoutPanel layout, int column, int row, string text)
    {
        layout.Controls.Add(new Label
        {
            Text = text,
            AutoSize = true,
            Margin = new Padding(4, 3, 8, 6)
        }, column, row);
    }

    private static TableLayoutPanel CreateFieldTable(int fieldsPerRow, params (string Label, Control Control)[] fields)
    {
        var perRow = Math.Max(1, fieldsPerRow);
        var rows = Math.Max(1, (int)Math.Ceiling(fields.Length / (double)perRow));
        var layout = new TableLayoutPanel
        {
            AutoSize = true,
            AutoSizeMode = AutoSizeMode.GrowAndShrink,
            ColumnCount = perRow * 2,
            RowCount = rows,
            Padding = new Padding(2)
        };
        for (var column = 0; column < perRow * 2; column += 1)
        {
            layout.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
        }
        for (var index = 0; index < fields.Length; index += 1)
        {
            var pair = index % perRow;
            var row = index / perRow;
            layout.Controls.Add(new Label
            {
                Text = fields[index].Label,
                AutoSize = true,
                Margin = new Padding(4, 6, 4, 3)
            }, pair * 2, row);
            fields[index].Control.Margin = new Padding(4, 3, 10, 3);
            layout.Controls.Add(fields[index].Control, pair * 2 + 1, row);
        }
        return layout;
    }

    private void WireInput(NumericUpDown input, string accessibleName, int width)
    {
        input.Width = width;
        input.AccessibleName = accessibleName;
        input.ValueChanged += InputValueChanged;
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

    private static NumericUpDown[] CreateInputs(int count, decimal minimum, decimal maximum)
    {
        var result = new NumericUpDown[count];
        for (var index = 0; index < result.Length; index += 1)
        {
            result[index] = MakeNumeric(minimum, maximum);
        }
        return result;
    }

    private static ItemPickerControl[] CreateItemPickers(int count)
    {
        var result = new ItemPickerControl[count];
        for (var index = 0; index < count; index += 1)
        {
            result[index] = new ItemPickerControl();
        }
        return result;
    }

    private static ComboBox MakeCharacterCombo()
    {
        var combo = new ThemedComboBox
        {
            DropDownStyle = ComboBoxStyle.DropDownList,
            Width = 300,
            MaxDropDownItems = 20
        };
        combo.Items.AddRange(SaveCatalog.CharacterLabels.Cast<object>().ToArray());
        return combo;
    }

    private static ComboBox MakeMemberSelector()
    {
        var combo = new ThemedComboBox
        {
            DropDownStyle = ComboBoxStyle.DropDownList,
            Width = 300,
            DropDownWidth = 380
        };
        for (var index = 0; index < SaveLayout.PartyRecordCount; index += 1)
        {
            combo.Items.Add($"Member {index + 1}");
        }
        return combo;
    }

    private static ComboBox MakeTemplateCopySourceCombo()
    {
        var combo = MakeTemplateCopyCombo();
        for (var index = 0; index < SaveLayout.TemplateCount; index += 1)
        {
            combo.Items.Add($"Template {index + 1}");
        }
        combo.SelectedIndex = 0;
        return combo;
    }

    private static ComboBox MakeTemplateCopyTargetCombo()
    {
        var combo = MakeTemplateCopyCombo();
        for (var index = 0; index < SaveLayout.PartyRecordCount; index += 1)
        {
            combo.Items.Add($"Member {index + 1}");
        }
        combo.SelectedIndex = 0;
        return combo;
    }

    private static ComboBox MakeTemplateCopyCombo()
    {
        return new ThemedComboBox
        {
            DropDownStyle = ComboBoxStyle.DropDownList,
            Width = 430,
            DropDownWidth = 520,
            MaxDropDownItems = 20
        };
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
        UpdateUiState();
    }

    private void PartyMemberSelectorChanged(object? sender, EventArgs e)
    {
        if (_updatingControls || _partyMemberSelector.SelectedIndex < 0)
        {
            return;
        }
        _selectedPartyMember = _partyMemberSelector.SelectedIndex;
        _templateCopyTarget.SelectedIndex = _selectedPartyMember;
        RefreshPartyView();
        UpdateUiState();
    }

    private void MagicMemberSelectorChanged(object? sender, EventArgs e)
    {
        if (_updatingControls || _magicMemberSelector.SelectedIndex < 0)
        {
            return;
        }
        _selectedMagicMember = _magicMemberSelector.SelectedIndex;
        RefreshMagicView();
        UpdateUiState();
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
        model.World.AreaNameId = (byte)_areaNameRawInput.Value;
        model.World.RegionUnlocked = (ushort)_regionWordInput.Value;
        for (var index = 0; index < SaveLayout.AreaConditionCount; index += 1)
        {
            model.World.AreaConditions[index] = (byte)_areaConditionInputs[index].Value;
        }

        var partyIndex = Math.Clamp(_selectedPartyMember, 0, SaveLayout.PartyRecordCount - 1);
        var member = model.Party[partyIndex];
        member.CharacterId = (byte)Math.Clamp(_partyCharacterId.SelectedIndex, 0, SaveLayout.CharacterTableCount - 1);
        for (var index = 0; index < SaveLayout.NameLength; index += 1)
        {
            member.Name[index] = (byte)_partyNameCodes[index].Value;
        }
        member.Hp = (ushort)_partyHp.Value;
        member.MaxHp = (ushort)_partyMaxHp.Value;
        member.Wp = (byte)_partyWp.Value;
        member.MaxWp = (byte)_partyMaxWp.Value;
        for (var index = 0; index < SaveLayout.StatsCount; index += 1)
        {
            member.Stats[index] = (byte)_partyStats[index].Value;
        }
        for (var index = 0; index < SaveLayout.ArmorCount; index += 1)
        {
            member.Armor[index] = (byte)Math.Clamp(_partyArmor[index].SelectedItemId, 0, byte.MaxValue);
            member.ArmorAux[index] = (byte)_partyArmorAux[index].Value;
        }
        for (var index = 0; index < SaveLayout.WeaponCount; index += 1)
        {
            member.Weapons[index].Id = (byte)Math.Clamp(_partyWeaponIds[index].SelectedItemId, 0, byte.MaxValue);
            member.Weapons[index].Uses = (byte)_partyWeaponUses[index].Value;
        }
        member.SexHand = (byte)_partySexHand.Value;
        member.StatusWord = (ushort)_partyStatusWord.Value;
        member.ReservedWord = (ushort)_partyReservedWord.Value;
        member.StateGate = (ushort)_partyStateGate.Value;
        member.ArmorLead = (byte)_partyArmorLead.Value;

        var magicMember = model.Party[Math.Clamp(_selectedMagicMember, 0, SaveLayout.PartyRecordCount - 1)];
        _magicColumns.ApplyColumns(magicMember.Magic);

        for (var index = 0; index < SaveLayout.InventorySlots; index += 1)
        {
            model.Inventory[index].Id = (byte)Math.Clamp(_inventoryPickers[index].SelectedItemId, 0, byte.MaxValue);
            model.Inventory[index].Qty = (byte)_inventoryQty[index].Value;
        }

        var template = model.Templates[Math.Clamp(_selectedTemplate, 0, SaveLayout.TemplateCount - 1)];
        template.CharacterId = (byte)Math.Clamp(_templateCharacterId.SelectedIndex, 0, SaveLayout.CharacterTableCount - 1);
        template.SexHand = (byte)_templateSexHand.Value;
        template.StatusWord = (ushort)_templateStatusWord.Value;
        template.Hp = (ushort)_templateHp.Value;
        template.MaxHp = (ushort)_templateMaxHp.Value;
        template.Wp = (byte)_templateWp.Value;
        template.MaxWp = (byte)_templateMaxWp.Value;
        template.ReservedWord = (ushort)_templateReservedWord.Value;
        template.StateGate = (ushort)_templateStateGate.Value;
        for (var index = 0; index < SaveLayout.StatsCount; index += 1)
        {
            template.Stats[index] = (byte)_templateStats[index].Value;
        }
        template.ArmorLead = (byte)_templateArmorLead.Value;
        for (var index = 0; index < SaveLayout.ArmorCount; index += 1)
        {
            template.Armor[index] = (byte)Math.Clamp(_templateArmor[index].SelectedItemId, 0, byte.MaxValue);
            template.ArmorAux[index] = (byte)_templateArmorAux[index].Value;
        }
        for (var index = 0; index < SaveLayout.WeaponCount; index += 1)
        {
            template.Weapons[index].Id = (byte)Math.Clamp(_templateWeaponIds[index].SelectedItemId, 0, byte.MaxValue);
            template.Weapons[index].Uses = (byte)_templateWeaponUses[index].Value;
        }
        _templateMagic.ApplyColumns(template.Magic);

        WithUpdating(() =>
        {
            UpdateDerivedLabels();
        });
    }

    private void RefreshEditorFromModel()
    {
        var hasFile = _session.HasFile;
        var model = _session.Model;
        var editable = hasFile && model is not null;
        if (hasFile && !editable)
        {
            _inactiveLabel.Text =
                $"Slot {_session.SelectedSlotNumber} is empty or invalid (missing CD CD marker at +0x9FE) and cannot be edited.";
        }
        UpdateWorkspaceVisibility();
        if (!editable || model is null)
        {
            _rawGrid.Rows.Clear();
            UpdateRawDirtyNote();
            return;
        }
        WithUpdating(() =>
        {
            _goldInput.Value = model.World.Gold;
            _jewelsInput.Value = model.World.Jewels;
            _partyCountInput.Value = model.World.PartyCount;
            _mapWordInput.Value = model.World.MapWord;
            RefreshAreaNameControls(model);
            RefreshWorldBitsControls(model);

            _selectedPartyMember = Math.Clamp(_selectedPartyMember, 0, SaveLayout.PartyRecordCount - 1);
            _partyMemberSelector.SelectedIndex = _selectedPartyMember;
            FillPartyControls(model.Party[_selectedPartyMember]);

            _selectedMagicMember = Math.Clamp(_selectedMagicMember, 0, SaveLayout.PartyRecordCount - 1);
            _magicMemberSelector.SelectedIndex = _selectedMagicMember;
            FillMagicControls(model.Party[_selectedMagicMember]);

            FillInventoryControls(model);

            _selectedTemplate = Math.Clamp(_selectedTemplate, 0, SaveLayout.TemplateCount - 1);
            _templateCopySource.SelectedIndex = _selectedTemplate;
            _templateCopyTarget.SelectedIndex = _selectedPartyMember;
            FillTemplateControls(model.Templates[_selectedTemplate]);
            FillTemplateRosterRows(model);

            UpdateDerivedLabels();
            FillRawBytesTab();
        });
    }

    private void RefreshPartyView()
    {
        var model = _session.Model;
        if (model is null)
        {
            return;
        }
        WithUpdating(() =>
        {
            _selectedPartyMember = Math.Clamp(_selectedPartyMember, 0, SaveLayout.PartyRecordCount - 1);
            _partyMemberSelector.SelectedIndex = _selectedPartyMember;
            FillPartyControls(model.Party[_selectedPartyMember]);
            UpdateDerivedLabels();
        });
    }

    private void RefreshMagicView()
    {
        var model = _session.Model;
        if (model is null)
        {
            return;
        }
        WithUpdating(() =>
        {
            _selectedMagicMember = Math.Clamp(_selectedMagicMember, 0, SaveLayout.PartyRecordCount - 1);
            _magicMemberSelector.SelectedIndex = _selectedMagicMember;
            FillMagicControls(model.Party[_selectedMagicMember]);
            UpdateDerivedLabels();
        });
    }

    private void FillPartyControls(PartyMember member)
    {
        _partyCharacterId.SelectedIndex = member.CharacterId;
        for (var index = 0; index < SaveLayout.NameLength; index += 1)
        {
            _partyNameCodes[index].Value = member.Name[index];
        }
        _partyHp.Value = member.Hp;
        _partyMaxHp.Value = member.MaxHp;
        _partyWp.Value = member.Wp;
        _partyMaxWp.Value = member.MaxWp;
        for (var index = 0; index < SaveLayout.StatsCount; index += 1)
        {
            _partyStats[index].Value = member.Stats[index];
        }
        for (var index = 0; index < SaveLayout.ArmorCount; index += 1)
        {
            _partyArmor[index].SelectedItemId = member.Armor[index];
            _partyArmorAux[index].Value = member.ArmorAux[index];
        }
        for (var index = 0; index < SaveLayout.WeaponCount; index += 1)
        {
            _partyWeaponIds[index].SelectedItemId = member.Weapons[index].Id;
            _partyWeaponUses[index].Value = member.Weapons[index].Uses;
        }
        _partySexHand.Value = member.SexHand;
        _partyStatusWord.Value = member.StatusWord;
        _partyReservedWord.Value = member.ReservedWord;
        _partyStateGate.Value = member.StateGate;
        _partyArmorLead.Value = member.ArmorLead;
    }

    private void FillMagicControls(PartyMember member)
    {
        _magicColumns.LoadColumns(member.Magic);
    }

    private void FillTemplateControls(MemberBody template)
    {
        _templateCharacterId.SelectedIndex = Math.Clamp((int)template.CharacterId, 0, SaveLayout.CharacterTableCount - 1);
        _templateSexHand.Value = template.SexHand;
        _templateStatusWord.Value = template.StatusWord;
        _templateHp.Value = template.Hp;
        _templateMaxHp.Value = template.MaxHp;
        _templateWp.Value = template.Wp;
        _templateMaxWp.Value = template.MaxWp;
        _templateReservedWord.Value = template.ReservedWord;
        _templateStateGate.Value = template.StateGate;
        for (var index = 0; index < SaveLayout.StatsCount; index += 1)
        {
            _templateStats[index].Value = template.Stats[index];
        }
        _templateArmorLead.Value = template.ArmorLead;
        for (var index = 0; index < SaveLayout.ArmorCount; index += 1)
        {
            _templateArmor[index].SelectedItemId = template.Armor[index];
            _templateArmorAux[index].Value = template.ArmorAux[index];
        }
        for (var index = 0; index < SaveLayout.WeaponCount; index += 1)
        {
            _templateWeaponIds[index].SelectedItemId = template.Weapons[index].Id;
            _templateWeaponUses[index].Value = template.Weapons[index].Uses;
        }
        _templateMagic.LoadColumns(template.Magic);
    }

    private void FillInventoryControls(SlotModel model)
    {
        for (var index = 0; index < SaveLayout.InventorySlots; index += 1)
        {
            _inventoryPickers[index].SelectedItemId = model.Inventory[index].Id;
            _inventoryQty[index].Value = model.Inventory[index].Qty;
        }
    }

    private void ResetItemFilters()
    {
        foreach (var picker in _partyArmor)
        {
            picker.ResetFilter();
        }
        foreach (var picker in _partyWeaponIds)
        {
            picker.ResetFilter();
        }
        foreach (var picker in _inventoryPickers)
        {
            picker.ResetFilter();
        }
        foreach (var picker in _templateArmor)
        {
            picker.ResetFilter();
        }
        foreach (var picker in _templateWeaponIds)
        {
            picker.ResetFilter();
        }
    }

    private void UpdateDerivedLabels()
    {
        var model = _session.Model;
        if (model is null)
        {
            return;
        }
        var partyIndex = Math.Clamp(_selectedPartyMember, 0, SaveLayout.PartyRecordCount - 1);
        var member = model.Party[partyIndex];
        var character = SaveCatalog.CharacterFor(member.CharacterId);
        _partyCharacterInfo.Text = character is null
            ? "Unknown character ID"
            : $"{character.Hex} {character.Name ?? "(blank table slot)"}{(string.IsNullOrEmpty(character.Role) ? "" : $" | {character.Role}")}";
        var decoded = SaveCatalog.DecodeName(member.Name);
        _partyNamePreview.Text = string.IsNullOrEmpty(decoded) ? "(blank)" : decoded;
        var memberName = character?.Name;
        if (string.IsNullOrEmpty(memberName))
        {
            memberName = decoded;
        }
        var active = partyIndex < model.World.PartyCount;
        _partyActiveNote.Text = active ? "Active party member" : "Placeholder beyond active party count";
        _partyMemberGroup.Text =
            $"Character {partyIndex + 1}{(string.IsNullOrEmpty(memberName) ? "" : $" - {memberName}")}{(active ? "" : " (placeholder)")}";

        var templateIndex = Math.Clamp(_selectedTemplate, 0, SaveLayout.TemplateCount - 1);
        var template = model.Templates[templateIndex];
        var templateCharacter = SaveCatalog.CharacterFor(template.CharacterId);
        _templateCharacterInfo.Text = templateCharacter is null
            ? "Unknown character ID"
            : $"{templateCharacter.Hex} {templateCharacter.Name ?? "(blank table slot)"}{(string.IsNullOrEmpty(templateCharacter.Role) ? "" : $" | {templateCharacter.Role}")}";
        var templateBase = SaveLayout.TemplateOffset + templateIndex * SaveLayout.TemplateBodySize;
        _templateGroup.Text =
            $"Template {templateIndex + 1}{(string.IsNullOrEmpty(templateCharacter?.Name) ? "" : $" - {templateCharacter!.Name}")}";
        _templateOffsetCaption.Text =
            $"body at slot+0x{templateBase:X4}..0x{templateBase + SaveLayout.TemplateBodySize - 1:X4} · " +
            $"0x{SaveLayout.TemplateBodySize:X2} bytes · names are rebuilt from the character table";
        WithUpdating(() =>
        {
            for (var index = 0; index < SaveLayout.PartyRecordCount; index += 1)
            {
                var label = BuildMemberSelectorLabel(model, index);
                if (_partyMemberSelector.Items.Count > index)
                {
                    _partyMemberSelector.Items[index] = label;
                }
                if (_magicMemberSelector.Items.Count > index)
                {
                    _magicMemberSelector.Items[index] = label;
                }
            }
            FillTemplateRosterRow(model, templateIndex);
            UpdateTemplateCopySelectors(model);
        });
    }

    private static string BuildMemberSelectorLabel(SlotModel model, int index)
    {
        var member = model.Party[index];
        var character = SaveCatalog.CharacterFor(member.CharacterId);
        var name = character?.Name;
        if (string.IsNullOrEmpty(name))
        {
            name = SaveCatalog.DecodeName(member.Name);
        }
        var suffix = string.IsNullOrEmpty(name) ? "" : $" - {name}";
        var placeholder = index >= model.World.PartyCount ? " (placeholder)" : "";
        return $"Member {index + 1}{suffix}{placeholder}";
    }

    private static string MemberDisplayName(SlotModel model, int index)
    {
        var member = model.Party[index];
        var character = SaveCatalog.CharacterFor(member.CharacterId);
        var name = character?.Name;
        if (string.IsNullOrEmpty(name))
        {
            name = SaveCatalog.DecodeName(member.Name);
        }
        return string.IsNullOrEmpty(name) ? "(blank)" : name;
    }

    private void TemplateRosterSelectionChanged(object? sender, EventArgs e)
    {
        if (_updatingControls || _templateRoster.SelectedIndices.Count == 0)
        {
            return;
        }
        _selectedTemplate = Math.Clamp(_templateRoster.SelectedIndices[0], 0, SaveLayout.TemplateCount - 1);
        _templateCopySource.SelectedIndex = _selectedTemplate;
        RefreshTemplateView();
        UpdateUiState();
    }

    private void RefreshTemplateView()
    {
        var model = _session.Model;
        if (model is null)
        {
            return;
        }
        WithUpdating(() =>
        {
            _selectedTemplate = Math.Clamp(_selectedTemplate, 0, SaveLayout.TemplateCount - 1);
            FillTemplateControls(model.Templates[_selectedTemplate]);
            UpdateDerivedLabels();
        });
    }

    private void CopyTemplateBodyFromUi()
    {
        var model = _session.Model;
        if (model is null)
        {
            return;
        }
        var sourceIndex = _templateCopySource.SelectedIndex;
        var targetIndex = _templateCopyTarget.SelectedIndex;
        if (sourceIndex < 0 || sourceIndex >= SaveLayout.TemplateCount
            || targetIndex < 0 || targetIndex >= SaveLayout.PartyRecordCount)
        {
            _messageLabel.Text = "Choose a source template and target party member.";
            return;
        }
        ApplyInputsToModel();
        var source = model.Templates[sourceIndex];
        var sourceCharacter = SaveCatalog.CharacterFor(source.CharacterId);
        var sourceName = string.IsNullOrEmpty(sourceCharacter?.Name) ? "(blank table slot)" : sourceCharacter!.Name!;
        var targetName = MemberDisplayName(model, targetIndex);
        var targetCell = model.World.Formation[targetIndex];
        SaveFormat.CopyTemplateBodyToPartyMember(model, sourceIndex, targetIndex);
        _selectedPartyMember = targetIndex;
        _messageLabel.Text =
            $"Copied template {sourceIndex + 1} ({sourceName}) body into party member #{targetIndex + 1} {targetName}. " +
            $"The target's 8-byte name codes and formation cell {targetCell} were kept; the active member count is unchanged. " +
            "This is an unsaved edit; Revert restores the previous record.";
        RefreshEditorFromModel();
        UpdateUiState();
    }

    private void FillTemplateRosterRows(SlotModel model)
    {
        _templateRoster.BeginUpdate();
        try
        {
            for (var index = 0; index < SaveLayout.TemplateCount; index += 1)
            {
                FillTemplateRosterRow(model, index);
            }
            var selectedIndex = Math.Clamp(_selectedTemplate, 0, SaveLayout.TemplateCount - 1);
            var item = _templateRoster.Items[selectedIndex];
            item.Selected = true;
            if (_templateRoster.IsHandleCreated)
            {
                _templateRoster.EnsureVisible(selectedIndex);
            }
        }
        finally
        {
            _templateRoster.EndUpdate();
        }
    }

    private void FillTemplateRosterRow(SlotModel model, int index)
    {
        if (index < 0 || index >= SaveLayout.TemplateCount || index >= _templateRoster.Items.Count)
        {
            return;
        }
        var template = model.Templates[index];
        var character = SaveCatalog.CharacterFor(template.CharacterId);
        var name = string.IsNullOrEmpty(character?.Name) ? "(blank table slot)" : character!.Name!;
        var item = _templateRoster.Items[index];
        SetSubItem(item, 1, name);
        SetSubItem(item, 2, $"0x{template.CharacterId:X2}");
        SetSubItem(item, 3, character?.Role ?? string.Empty);
        SetSubItem(item, 4, $"{template.Hp} / {template.MaxHp}");
        SetSubItem(item, 5, $"{template.Wp} / {template.MaxWp}");
        SetSubItem(item, 6, $"slot+0x{SaveLayout.TemplateOffset + index * SaveLayout.TemplateBodySize:X4}");
    }

    private static void SetSubItem(ListViewItem item, int index, string text)
    {
        if (index < item.SubItems.Count && !string.Equals(item.SubItems[index].Text, text, StringComparison.Ordinal))
        {
            item.SubItems[index].Text = text;
        }
    }

    private void UpdateTemplateCopySelectors(SlotModel model)
    {
        for (var index = 0; index < SaveLayout.TemplateCount && index < _templateCopySource.Items.Count; index += 1)
        {
            var label = BuildTemplateCopySourceLabel(model, index);
            if (!string.Equals(_templateCopySource.GetItemText(_templateCopySource.Items[index]), label, StringComparison.Ordinal))
            {
                _templateCopySource.Items[index] = label;
            }
        }
        for (var index = 0; index < SaveLayout.PartyRecordCount && index < _templateCopyTarget.Items.Count; index += 1)
        {
            var label = BuildTemplateCopyTargetLabel(model, index);
            if (!string.Equals(_templateCopyTarget.GetItemText(_templateCopyTarget.Items[index]), label, StringComparison.Ordinal))
            {
                _templateCopyTarget.Items[index] = label;
            }
        }
    }

    private static string BuildTemplateCopySourceLabel(SlotModel model, int index)
    {
        var template = model.Templates[index];
        var character = SaveCatalog.CharacterFor(template.CharacterId);
        var name = string.IsNullOrEmpty(character?.Name) ? "(blank table slot)" : character!.Name!;
        return $"Template {index + 1} - {name} (ID 0x{template.CharacterId:X2})";
    }

    private static string BuildTemplateCopyTargetLabel(SlotModel model, int index)
    {
        var member = model.Party[index];
        var placeholder = index >= model.World.PartyCount ? " (placeholder)" : string.Empty;
        return $"#{index + 1} {MemberDisplayName(model, index)}{placeholder} [ID 0x{member.CharacterId:X2}, cell {model.World.Formation[index]}]";
    }

    private void WithUpdating(Action action)
    {
        var previous = _updatingControls;
        _updatingControls = true;
        try
        {
            action();
        }
        finally
        {
            _updatingControls = previous;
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
                $"{_session.SaveFile!.Size} bytes | SHA-256 {ShortHash(_session.FileHash ?? "")}";
            _fileHintLabel.Text =
                "Drop a .srm anywhere to open another. Saves write in place with a .bak backup.";
        }
        else
        {
            _pathLabel.Text = "No save file open";
            _metaLabel.Text = "Use Open... or drop a .srm file here.";
            _fileHintLabel.Text = "Open a .srm or drop one here. Saves write in place and create a .bak backup first.";
        }
        _pathLabel.AccessibleName = hasFile ? $"Open save file path: {_session.FilePath}" : "No save file open";
        ResizeRail();
        UpdateSlotButtons();
        UpdateSectionButtons();
        UpdateStatusLabel();
        UpdateRawDirtyNote();
    }

    private void ResizeRail()
    {
        if (_railPanel.ClientSize.Width <= 0)
        {
            return;
        }
        var width = Math.Max(
            180,
            _railPanel.ClientSize.Width - _railPanel.Padding.Horizontal - SystemInformation.VerticalScrollBarWidth - 2);
        var inner = Math.Max(120, width - _railFileCard.Padding.Horizontal);
        var wrapSize = new Size(inner, 0);
        if (_metaLabel.MaximumSize != wrapSize)
        {
            _metaLabel.MaximumSize = wrapSize;
        }
        if (_fileHintLabel.MaximumSize != wrapSize)
        {
            _fileHintLabel.MaximumSize = wrapSize;
        }
        _railFileCard.Width = width;
        var preferred = _railFileCard.GetPreferredSize(new Size(width, 0));
        _railFileCard.Size = new Size(width, preferred.Height);
        foreach (var button in _slotButtons)
        {
            button.Width = width;
        }
        foreach (var button in _sectionButtons)
        {
            button.Width = width;
        }
    }

    private void SelectSection(int index)
    {
        if (index < 0 || index >= _sectionPages.Length || _selectedSection == index)
        {
            return;
        }
        _selectedSection = index;
        UpdateWorkspaceVisibility();
    }

    private void UpdateWorkspaceVisibility()
    {
        var hasFile = _session.HasFile;
        var editable = hasFile && _session.Model is not null;
        _noFileLabel.Visible = !hasFile;
        _inactiveLabel.Visible = hasFile && !editable;
        for (var index = 0; index < _sectionPages.Length; index += 1)
        {
            _sectionPages[index].Visible = editable && index == _selectedSection;
        }
        UpdateSectionButtons();
    }

    private void UpdateSectionButtons()
    {
        for (var index = 0; index < _sectionButtons.Length; index += 1)
        {
            var selected = index == _selectedSection;
            _sectionButtons[index].Text = $"{(selected ? "> " : "  ")}{_sectionTitles[index]}";
            _sectionButtons[index].Font = selected ? _selectedBoldFont! : Font;
        }
    }

    private static string SlotAreaName(byte id)
    {
        var entry = SaveCatalog.AreaNameFor(id);
        if (entry is not null)
        {
            return entry.En;
        }
        return id >= 0x45 && id <= 0x4C ? "(blank)" : "(unlisted)";
    }

    private void UpdateSlotButtons()
    {
        for (var index = 0; index < _slotButtons.Length; index += 1)
        {
            var button = _slotButtons[index];
            if (!_session.HasFile || _session.SaveFile is null)
            {
                button.Text = $"Slot {index + 1}";
                button.Font = Font;
                button.Height = 46;
                continue;
            }
            var slot = _session.SaveFile.Slots[index];
            var selected = _session.SelectedSlotNumber == slot.Index;
            button.Font = selected ? _selectedBoldFont! : Font;
            var prefix = selected ? "> " : "  ";
            if (slot.Active && slot.Model is not null)
            {
                var checksumLine = slot.Checksum.Ok
                    ? $"Checksum OK (0x{slot.Checksum.Stored:X4})"
                    : $"Checksum MISMATCH{Environment.NewLine}stored 0x{slot.Checksum.Stored:X4}, computed 0x{slot.Checksum.Computed:X4}";
                button.Text =
                    $"{prefix}Slot {slot.Index} - Active{Environment.NewLine}" +
                    $"{checksumLine}{Environment.NewLine}" +
                    $"Gold {slot.Model.World.Gold} | Party {slot.Model.World.PartyCount}/{SaveLayout.PartyRecordCount}{Environment.NewLine}" +
                    $"Label 0x{slot.Model.World.AreaNameId:X2} {SlotAreaName(slot.Model.World.AreaNameId)}";
                button.Height = slot.Checksum.Ok ? 76 : 94;
            }
            else
            {
                button.Text = $"{prefix}Slot {slot.Index} - Empty{Environment.NewLine}No CD CD marker";
                button.Height = 48;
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
            if (_session.Model is { } model)
            {
                text.Append($" | Save-screen label: {SaveCatalog.AreaNameSummaryText(model.World.AreaNameId)}");
            }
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
            _selectedPartyMember = 0;
            _selectedMagicMember = 0;
            _selectedTemplate = 0;
            _messageLabel.Text = $"Opened {Path.GetFileName(_session.FilePath)}.";
            ResetItemFilters();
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
        _selectedPartyMember = 0;
        _selectedMagicMember = 0;
        _selectedTemplate = 0;
        _messageLabel.Text = $"Selected slot {slotNumber}.";
        ResetItemFilters();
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

    private void ToggleTheme()
    {
        var next = _theme == EditorTheme.Dark ? EditorTheme.Light : EditorTheme.Dark;
        ApplyEditorTheme(next, save: true);
    }

    private void ApplyEditorTheme(EditorTheme theme, bool save)
    {
        _theme = theme;
        ThemeManager.Apply(this, theme == EditorTheme.Dark ? ThemePalette.Dark : ThemePalette.Light);
        UpdateThemeButton();
        ApplyTitleBarTheme();
        if (save)
        {
            _themeSettings.SaveTheme(_theme);
        }
    }

    private void UpdateThemeButton()
    {
        var dark = _theme == EditorTheme.Dark;
        _themeButton.Text = dark ? "Light mode" : "Dark mode";
        _themeButton.AccessibleName = dark ? "Switch to light mode" : "Switch to dark mode";
    }

    private void ApplyTitleBarTheme()
    {
        if (!IsHandleCreated)
        {
            return;
        }
        var value = _theme == EditorTheme.Dark ? 1 : 0;
        try
        {
            if (DwmSetWindowAttribute(Handle, 20, ref value, sizeof(int)) != 0)
            {
                DwmSetWindowAttribute(Handle, 19, ref value, sizeof(int));
            }
        }
        catch (DllNotFoundException)
        {
            // Older Windows builds do not expose the immersive title-bar attribute.
        }
        catch (EntryPointNotFoundException)
        {
        }
    }

    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        ApplyTitleBarTheme();
    }

    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attribute, ref int attributeValue, int attributeSize);

    protected override void Dispose(bool disposing)
    {
        if (disposing)
        {
            _rawHexFont.Dispose();
            _selectedBoldFont?.Dispose();
        }
        base.Dispose(disposing);
    }
}
