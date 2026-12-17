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
    private readonly TabControl _tabs = new();
    private readonly TabPage _worldTab = new("World");
    private readonly TabPage _partyTab = new("Party");
    private readonly TabPage _magicTab = new("Magic");
    private readonly TabPage _inventoryTab = new("Inventory");
    private readonly GroupBox _worldGroup = new();
    private readonly GroupBox _partyMemberGroup = new();

    private readonly NumericUpDown _goldInput = MakeNumeric(0, ushort.MaxValue);
    private readonly NumericUpDown _jewelsInput = MakeNumeric(0, byte.MaxValue);
    private readonly NumericUpDown _partyCountInput = MakeNumeric(0, SaveLayout.PartyRecordCount);
    private readonly NumericUpDown _mapWordInput = MakeNumeric(SaveLayout.FieldMapWordMin, SaveLayout.FieldMapWordMax, hex: true);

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

    private readonly ComboBox _magicMemberSelector = MakeMemberSelector();
    private readonly ComboBox[] _magicElements = new ComboBox[SaveLayout.MagicColumnCount];
    private readonly NumericUpDown[] _magicCurrent = CreateInputs(SaveLayout.MagicColumnCount, 0, 127);
    private readonly NumericUpDown[] _magicMax = CreateInputs(SaveLayout.MagicColumnCount, 0, byte.MaxValue);
    private readonly NumericUpDown[] _magicMask = CreateInputs(SaveLayout.MagicColumnCount, 0, byte.MaxValue);
    private readonly Label[] _magicSpellTitles = new Label[SaveLayout.MagicColumnCount];
    private readonly CheckBox[][] _magicSpellChecks = new CheckBox[SaveLayout.MagicColumnCount][];
    private readonly GroupBox[] _magicColumnGroups = new GroupBox[SaveLayout.MagicColumnCount];

    private readonly ItemPickerControl[] _inventoryPickers = CreateItemPickers(SaveLayout.InventorySlots);
    private readonly NumericUpDown[] _inventoryQty = CreateInputs(SaveLayout.InventorySlots, 0, byte.MaxValue);

    private readonly Label _statusLabel = new();
    private readonly Label _messageLabel = new();
    private int _selectedPartyMember;
    private int _selectedMagicMember;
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
        Size = new Size(1020, 800);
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

        var editorHost = new Panel
        {
            Dock = DockStyle.Fill,
            Margin = new Padding(0, 0, 0, 10)
        };
        _noFileLabel.Text = "No save file open.";
        _noFileLabel.Dock = DockStyle.Fill;
        _noFileLabel.TextAlign = ContentAlignment.MiddleCenter;
        _inactiveLabel.AutoSize = false;
        _inactiveLabel.Dock = DockStyle.Fill;
        _inactiveLabel.TextAlign = ContentAlignment.MiddleCenter;
        _inactiveLabel.Visible = false;
        _tabs.Dock = DockStyle.Fill;
        BuildTabs();
        editorHost.Controls.Add(_tabs);
        editorHost.Controls.Add(_noFileLabel);
        editorHost.Controls.Add(_inactiveLabel);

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
        root.Controls.Add(editorHost, 0, 3);
        root.Controls.Add(statusPanel, 0, 4);
        Controls.Add(root);

        EnableDropTargets(this);
        FormClosing += MainForm_FormClosing;
    }

    private void BuildTabs()
    {
        _worldTab.UseVisualStyleBackColor = true;
        _partyTab.UseVisualStyleBackColor = true;
        _magicTab.UseVisualStyleBackColor = true;
        _inventoryTab.UseVisualStyleBackColor = true;
        _tabs.TabPages.AddRange(new[] { _worldTab, _partyTab, _magicTab, _inventoryTab });
        BuildWorldTab();
        BuildPartyTab();
        BuildMagicTab();
        BuildInventoryTab();
    }

    private void BuildWorldTab()
    {
        var scroll = CreateTabScrollPanel();
        BuildWorldGroup();
        scroll.Controls.Add(_worldGroup);
        _worldTab.Controls.Add(scroll);
    }

    private void BuildWorldGroup()
    {
        _worldGroup.Text = "World basics";
        _worldGroup.AutoSize = true;
        _worldGroup.AutoSizeMode = AutoSizeMode.GrowAndShrink;
        _worldGroup.Padding = new Padding(10);
        _worldGroup.Margin = new Padding(0, 0, 0, 10);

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
        _partyMemberGroup.Padding = new Padding(10);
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

        var identity = CreateSection("Character identity (record +0x08)");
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
        identity.Controls.Add(identityRow);
        content.Controls.Add(identity);

        var nameSection = CreateSection("Name codes (record +0x00..0x07)");
        var nameFields = new (string Label, Control Control)[SaveLayout.NameLength];
        for (var index = 0; index < SaveLayout.NameLength; index += 1)
        {
            var input = _partyNameCodes[index];
            input.Width = 62;
            input.AccessibleName = $"Name code {index + 1}";
            input.ValueChanged += InputValueChanged;
            nameFields[index] = ($"Name {index + 1}", input);
        }
        var nameLayout = new FlowLayoutPanel
        {
            FlowDirection = FlowDirection.TopDown,
            WrapContents = false,
            AutoSize = true,
            AutoSizeMode = AutoSizeMode.GrowAndShrink,
            Margin = new Padding(0),
            Padding = new Padding(0)
        };
        nameLayout.Controls.Add(CreateFieldTable(4, nameFields));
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
        nameLayout.Controls.Add(previewRow);
        nameSection.Controls.Add(nameLayout);
        content.Controls.Add(nameSection);

        var vitals = CreateSection("Vitals");
        WireInput(_partyHp, "HP", 90);
        WireInput(_partyMaxHp, "Max HP", 90);
        WireInput(_partyWp, "WP", 90);
        WireInput(_partyMaxWp, "Max WP", 90);
        vitals.Controls.Add(CreateFieldTable(
            4,
            ("HP (0-65535)", _partyHp),
            ("Max HP (0-65535)", _partyMaxHp),
            ("WP (0-255)", _partyWp),
            ("Max WP (0-255)", _partyMaxWp)));
        content.Controls.Add(vitals);

        var stats = CreateSection("Stats (record +0x14..0x1B)");
        var statFields = new (string Label, Control Control)[SaveLayout.StatsCount];
        for (var index = 0; index < SaveLayout.StatsCount; index += 1)
        {
            var label = SaveCatalog.StatLabels[index];
            WireInput(_partyStats[index], label, 90);
            statFields[index] = (label, _partyStats[index]);
        }
        stats.Controls.Add(CreateFieldTable(2, statFields));
        content.Controls.Add(stats);

        var armor = CreateSection("Armor (seven item/auxiliary pairs, record +0x2C..0x38)");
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
        armor.Controls.Add(armorLayout);
        content.Controls.Add(armor);

        var weapons = CreateSection("Weapons (eight ID/uses pairs, record +0x3A..0x49)");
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
        weapons.Controls.Add(weaponLayout);
        content.Controls.Add(weapons);

        var packed = CreateSection("Additional packed fields (advanced)");
        var packedLayout = new FlowLayoutPanel
        {
            FlowDirection = FlowDirection.TopDown,
            WrapContents = false,
            AutoSize = true,
            AutoSizeMode = AutoSizeMode.GrowAndShrink,
            Margin = new Padding(0),
            Padding = new Padding(0)
        };
        packedLayout.Controls.Add(new Label
        {
            Text = "Raw packed record bytes kept alongside the visible stats.",
            AutoSize = true,
            ForeColor = SystemColors.GrayText,
            Margin = new Padding(4, 0, 4, 6)
        });
        WireInput(_partySexHand, "Sex/hand byte", 90);
        WireInput(_partyStatusWord, "Status word", 90);
        WireInput(_partyReservedWord, "Reserved word", 90);
        WireInput(_partyStateGate, "State gate word", 90);
        WireInput(_partyArmorLead, "Armor lead byte", 90);
        packedLayout.Controls.Add(CreateFieldTable(
            2,
            ("Sex/hand byte (0-255)", _partySexHand),
            ("Status word (0-65535)", _partyStatusWord),
            ("Reserved word (0-65535)", _partyReservedWord),
            ("State gate word (0-65535)", _partyStateGate),
            ("Armor lead byte (0-255)", _partyArmorLead)));
        packed.Controls.Add(packedLayout);
        content.Controls.Add(packed);

        _partyMemberGroup.Controls.Add(content);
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
        for (var column = 0; column < SaveLayout.MagicColumnCount; column += 1)
        {
            BuildMagicColumnGroup(column);
            scroll.Controls.Add(_magicColumnGroups[column]);
        }
        _magicTab.Controls.Add(scroll);
    }

    private void BuildMagicColumnGroup(int column)
    {
        var pair = SaveCatalog.MagicPairForColumn(column);
        var group = new GroupBox
        {
            Text = $"Column {column + 1} (record +0x{0x1C + column:X2}) - {pair.FirstElement} / {pair.SecondElement}",
            AutoSize = true,
            AutoSizeMode = AutoSizeMode.GrowAndShrink,
            Padding = new Padding(10),
            Margin = new Padding(0, 0, 0, 8)
        };
        var layout = new TableLayoutPanel
        {
            AutoSize = true,
            AutoSizeMode = AutoSizeMode.GrowAndShrink,
            ColumnCount = 1,
            RowCount = 3,
            Margin = new Padding(0)
        };
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));

        var fieldsRow = new FlowLayoutPanel
        {
            AutoSize = true,
            AutoSizeMode = AutoSizeMode.GrowAndShrink,
            WrapContents = true,
            Margin = new Padding(0, 0, 0, 4)
        };
        fieldsRow.Controls.Add(new Label
        {
            Text = "Active element",
            AutoSize = true,
            Margin = new Padding(4, 6, 4, 3)
        });
        var elementCombo = new ComboBox
        {
            DropDownStyle = ComboBoxStyle.DropDownList,
            Width = 120,
            AccessibleName = $"Column {column + 1} active element",
            Margin = new Padding(4, 3, 12, 3)
        };
        elementCombo.Items.Add(pair.FirstElement);
        elementCombo.Items.Add(pair.SecondElement);
        elementCombo.SelectedIndexChanged += (_, _) => MagicElementChanged(column);
        _magicElements[column] = elementCombo;
        fieldsRow.Controls.Add(elementCombo);

        WireMagicField(fieldsRow, "Current (0-127)", _magicCurrent[column], $"Column {column + 1} current level");
        WireMagicField(fieldsRow, "Max (0-255)", _magicMax[column], $"Column {column + 1} max level");
        WireMagicField(fieldsRow, "Mask (0-255)", _magicMask[column], $"Column {column + 1} spell mask");

        var spellHeader = new FlowLayoutPanel
        {
            AutoSize = true,
            AutoSizeMode = AutoSizeMode.GrowAndShrink,
            WrapContents = false,
            Margin = new Padding(0, 0, 0, 4)
        };
        _magicSpellTitles[column] = new Label
        {
            AutoSize = true,
            Margin = new Padding(4, 5, 12, 0)
        };
        spellHeader.Controls.Add(_magicSpellTitles[column]);
        var allButton = new Button
        {
            Text = "All",
            AutoSize = true,
            MinimumSize = new Size(52, 28),
            Margin = new Padding(0, 0, 6, 0),
            UseVisualStyleBackColor = true,
            AccessibleName = $"Column {column + 1} check all spells"
        };
        allButton.Click += (_, _) => ApplyMagicMask(column, 0xFF);
        var noneButton = new Button
        {
            Text = "None",
            AutoSize = true,
            MinimumSize = new Size(52, 28),
            Margin = new Padding(0, 0, 6, 0),
            UseVisualStyleBackColor = true,
            AccessibleName = $"Column {column + 1} clear all spells"
        };
        noneButton.Click += (_, _) => ApplyMagicMask(column, 0);
        spellHeader.Controls.Add(allButton);
        spellHeader.Controls.Add(noneButton);

        var spellPanel = new FlowLayoutPanel
        {
            AutoSize = true,
            AutoSizeMode = AutoSizeMode.GrowAndShrink,
            WrapContents = true,
            Margin = new Padding(0),
            Padding = new Padding(2)
        };
        var checks = new CheckBox[SaveCatalog.SpellsPerElement];
        for (var bit = 0; bit < SaveCatalog.SpellsPerElement; bit += 1)
        {
            var check = new CheckBox
            {
                AutoSize = true,
                UseVisualStyleBackColor = true,
                Margin = new Padding(4, 3, 12, 3)
            };
            check.CheckedChanged += (_, _) => MagicSpellChanged(column);
            checks[bit] = check;
            spellPanel.Controls.Add(check);
        }
        _magicSpellChecks[column] = checks;

        layout.Controls.Add(fieldsRow, 0, 0);
        layout.Controls.Add(spellHeader, 0, 1);
        layout.Controls.Add(spellPanel, 0, 2);
        group.Controls.Add(layout);
        _magicColumnGroups[column] = group;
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

    private void WireMagicField(FlowLayoutPanel container, string labelText, NumericUpDown input, string accessibleName)
    {
        container.Controls.Add(new Label
        {
            Text = labelText,
            AutoSize = true,
            Margin = new Padding(4, 6, 4, 3)
        });
        input.Width = 90;
        input.AccessibleName = accessibleName;
        input.Margin = new Padding(4, 3, 12, 3);
        input.ValueChanged += InputValueChanged;
        container.Controls.Add(input);
    }

    private static FlowLayoutPanel CreateTabScrollPanel()
    {
        return new FlowLayoutPanel
        {
            Dock = DockStyle.Fill,
            FlowDirection = FlowDirection.TopDown,
            WrapContents = false,
            AutoScroll = true,
            Padding = new Padding(10),
            Margin = new Padding(0)
        };
    }

    private static GroupBox CreateSection(string title)
    {
        return new GroupBox
        {
            Text = title,
            AutoSize = true,
            AutoSizeMode = AutoSizeMode.GrowAndShrink,
            Padding = new Padding(10),
            Margin = new Padding(0, 0, 0, 8)
        };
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
        var combo = new ComboBox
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
        var combo = new ComboBox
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

    private void MagicElementChanged(int column)
    {
        if (_updatingControls)
        {
            return;
        }
        var model = _session.Model;
        if (model is null)
        {
            return;
        }
        var magic = model.Party[Math.Clamp(_selectedMagicMember, 0, SaveLayout.PartyRecordCount - 1)].Magic[column];
        var stored = (byte)Math.Clamp(_magicElements[column].SelectedIndex, 0, 1);
        magic.Stored = stored;
        WithUpdating(() => UpdateMagicColumnSpells(column, stored, magic.Mask));
        UpdateUiState();
    }

    private void MagicSpellChanged(int column)
    {
        if (_updatingControls)
        {
            return;
        }
        var model = _session.Model;
        if (model is null)
        {
            return;
        }
        var mask = 0;
        var checks = _magicSpellChecks[column];
        for (var bit = 0; bit < checks.Length; bit += 1)
        {
            if (checks[bit].Checked)
            {
                mask |= 1 << bit;
            }
        }
        var magic = model.Party[Math.Clamp(_selectedMagicMember, 0, SaveLayout.PartyRecordCount - 1)].Magic[column];
        magic.Stored = (byte)Math.Clamp(_magicElements[column].SelectedIndex, 0, 1);
        magic.Current = (byte)_magicCurrent[column].Value;
        magic.Max = (byte)_magicMax[column].Value;
        magic.Mask = (byte)mask;
        WithUpdating(() => _magicMask[column].Value = mask);
        UpdateUiState();
    }

    private void ApplyMagicMask(int column, int mask)
    {
        var model = _session.Model;
        if (model is null)
        {
            return;
        }
        var magic = model.Party[Math.Clamp(_selectedMagicMember, 0, SaveLayout.PartyRecordCount - 1)].Magic[column];
        magic.Stored = (byte)Math.Clamp(_magicElements[column].SelectedIndex, 0, 1);
        magic.Current = (byte)_magicCurrent[column].Value;
        magic.Max = (byte)_magicMax[column].Value;
        magic.Mask = (byte)mask;
        WithUpdating(() =>
        {
            _magicMask[column].Value = mask;
            UpdateMagicColumnSpells(column, magic.Stored, magic.Mask);
        });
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
        for (var column = 0; column < SaveLayout.MagicColumnCount; column += 1)
        {
            var magic = magicMember.Magic[column];
            magic.Stored = (byte)Math.Clamp(_magicElements[column].SelectedIndex, 0, 1);
            magic.Current = (byte)_magicCurrent[column].Value;
            magic.Max = (byte)_magicMax[column].Value;
            magic.Mask = (byte)_magicMask[column].Value;
        }

        for (var index = 0; index < SaveLayout.InventorySlots; index += 1)
        {
            model.Inventory[index].Id = (byte)Math.Clamp(_inventoryPickers[index].SelectedItemId, 0, byte.MaxValue);
            model.Inventory[index].Qty = (byte)_inventoryQty[index].Value;
        }

        WithUpdating(() =>
        {
            SyncMagicSpellChecksFromModel();
            UpdateDerivedLabels();
        });
    }

    private void RefreshEditorFromModel()
    {
        var hasFile = _session.HasFile;
        var model = _session.Model;
        var editable = hasFile && model is not null;
        _noFileLabel.Visible = !hasFile;
        _inactiveLabel.Visible = hasFile && !editable;
        _tabs.Visible = editable;
        if (hasFile && !editable)
        {
            _inactiveLabel.Text =
                $"Slot {_session.SelectedSlotNumber} is empty or invalid (missing CD CD marker at +0x9FE) and cannot be edited.";
        }
        if (!editable || model is null)
        {
            return;
        }
        WithUpdating(() =>
        {
            _goldInput.Value = model.World.Gold;
            _jewelsInput.Value = model.World.Jewels;
            _partyCountInput.Value = model.World.PartyCount;
            _mapWordInput.Value = model.World.MapWord;

            _selectedPartyMember = Math.Clamp(_selectedPartyMember, 0, SaveLayout.PartyRecordCount - 1);
            _partyMemberSelector.SelectedIndex = _selectedPartyMember;
            FillPartyControls(model.Party[_selectedPartyMember]);

            _selectedMagicMember = Math.Clamp(_selectedMagicMember, 0, SaveLayout.PartyRecordCount - 1);
            _magicMemberSelector.SelectedIndex = _selectedMagicMember;
            FillMagicControls(model.Party[_selectedMagicMember]);

            FillInventoryControls(model);

            UpdateDerivedLabels();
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
        for (var column = 0; column < SaveLayout.MagicColumnCount; column += 1)
        {
            var magic = member.Magic[column];
            _magicElements[column].SelectedIndex = magic.Stored;
            _magicCurrent[column].Value = magic.Current;
            _magicMax[column].Value = magic.Max;
            _magicMask[column].Value = magic.Mask;
            UpdateMagicColumnSpells(column, magic.Stored, magic.Mask);
        }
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
    }

    private void SyncMagicSpellChecksFromModel()
    {
        var model = _session.Model;
        if (model is null)
        {
            return;
        }
        var member = model.Party[Math.Clamp(_selectedMagicMember, 0, SaveLayout.PartyRecordCount - 1)];
        for (var column = 0; column < SaveLayout.MagicColumnCount; column += 1)
        {
            var magic = member.Magic[column];
            UpdateMagicColumnSpells(column, magic.Stored, magic.Mask);
        }
    }

    private void UpdateMagicColumnSpells(int column, int stored, int mask)
    {
        var element = SaveCatalog.ElementForColumn(column, stored);
        _magicSpellTitles[column].Text = $"{element.Name} spells";
        var checks = _magicSpellChecks[column];
        for (var bit = 0; bit < checks.Length; bit += 1)
        {
            var spell = element.Spells[bit];
            var check = checks[bit];
            check.Text = $"0x{spell.BitMask:X2} {spell.Name}";
            check.AccessibleName = $"Column {column + 1} {element.Name} bit {spell.Bit}: {spell.Name}";
            check.Checked = (mask & spell.BitMask) != 0;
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
            _selectedPartyMember = 0;
            _selectedMagicMember = 0;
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
}
