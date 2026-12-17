using Rs1SaveEditor.Core;

namespace Rs1SaveEditor.WinForms;

/// <summary>
/// Shared editor for the five packed magic/spell columns (active element, current, max, mask
/// and the verified per-element spell checkboxes with All/None). Used by both the Magic tab
/// and the Template Roster editor so both expose identical column behavior.
/// </summary>
public sealed class MagicColumnsEditor : FlowLayoutPanel
{
    private readonly ComboBox[] _elements = new ComboBox[SaveLayout.MagicColumnCount];
    private readonly NumericUpDown[] _current = CreateInputs(0, 127);
    private readonly NumericUpDown[] _max = CreateInputs(0, byte.MaxValue);
    private readonly NumericUpDown[] _mask = CreateInputs(0, byte.MaxValue);
    private readonly Label[] _spellTitles = new Label[SaveLayout.MagicColumnCount];
    private readonly CheckBox[][] _spellChecks = new CheckBox[SaveLayout.MagicColumnCount][];
    private readonly string _accessiblePrefix;
    private readonly string _offsetName;
    private readonly int _offsetBase;
    private bool _updating;

    public event EventHandler? ColumnsChanged;

    public MagicColumnsEditor()
        : this(string.Empty, "record", 0x1C)
    {
    }

    public MagicColumnsEditor(string accessiblePrefix, string offsetName, int offsetBase)
    {
        _accessiblePrefix = accessiblePrefix;
        _offsetName = offsetName;
        _offsetBase = offsetBase;
        FlowDirection = FlowDirection.TopDown;
        WrapContents = false;
        AutoSize = true;
        AutoSizeMode = AutoSizeMode.GrowAndShrink;
        Margin = new Padding(0);
        Padding = new Padding(0);
        for (var column = 0; column < SaveLayout.MagicColumnCount; column += 1)
        {
            Controls.Add(BuildColumn(column));
        }
    }

    public void LoadColumns(IReadOnlyList<MagicColumn> columns)
    {
        ArgumentNullException.ThrowIfNull(columns);
        if (columns.Count != SaveLayout.MagicColumnCount)
        {
            throw new ArgumentException($"Expected {SaveLayout.MagicColumnCount} magic columns.", nameof(columns));
        }
        WithUpdating(() =>
        {
            for (var column = 0; column < SaveLayout.MagicColumnCount; column += 1)
            {
                var magic = columns[column];
                var stored = (int)Math.Clamp((int)magic.Stored, 0, 1);
                _elements[column].SelectedIndex = stored;
                _current[column].Value = Math.Clamp((int)magic.Current, 0, 127);
                _max[column].Value = Math.Clamp((int)magic.Max, 0, byte.MaxValue);
                _mask[column].Value = Math.Clamp((int)magic.Mask, 0, byte.MaxValue);
                UpdateColumnSpells(column, stored, magic.Mask);
            }
        });
    }

    public void ApplyColumns(IReadOnlyList<MagicColumn> columns)
    {
        ArgumentNullException.ThrowIfNull(columns);
        if (columns.Count != SaveLayout.MagicColumnCount)
        {
            throw new ArgumentException($"Expected {SaveLayout.MagicColumnCount} magic columns.", nameof(columns));
        }
        for (var column = 0; column < SaveLayout.MagicColumnCount; column += 1)
        {
            var magic = columns[column];
            magic.Stored = (byte)Math.Clamp(_elements[column].SelectedIndex, 0, 1);
            magic.Current = (byte)_current[column].Value;
            magic.Max = (byte)_max[column].Value;
            magic.Mask = (byte)_mask[column].Value;
        }
    }

    private GroupBox BuildColumn(int column)
    {
        var pair = SaveCatalog.MagicPairForColumn(column);
        var rowOffset = _offsetBase + column;
        var group = new ThemedGroupBox
        {
            Text = $"Column {column + 1} - {pair.FirstElement} / {pair.SecondElement}",
            AutoSize = true,
            AutoSizeMode = AutoSizeMode.GrowAndShrink,
            Padding = new Padding(8, 6, 8, 7),
            Margin = new Padding(0, 0, 0, 6)
        };
        var layout = new TableLayoutPanel
        {
            AutoSize = true,
            AutoSizeMode = AutoSizeMode.GrowAndShrink,
            ColumnCount = 1,
            RowCount = 4,
            Margin = new Padding(0)
        };
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
        layout.Controls.Add(new Label
        {
            Text = $"{_offsetName} +0x{rowOffset:X2} current, +0x{rowOffset + SaveLayout.MagicColumnStride:X2} max, +0x{rowOffset + SaveLayout.MagicColumnStride * 2:X2} mask",
            AutoSize = true,
            ForeColor = SystemColors.GrayText,
            Margin = new Padding(4, 0, 4, 4)
        }, 0, 0);

        var fieldsRow = new FlowLayoutPanel
        {
            AutoSize = true,
            AutoSizeMode = AutoSizeMode.GrowAndShrink,
            WrapContents = true,
            MaximumSize = new Size(540, 0),
            Margin = new Padding(0, 0, 0, 4)
        };
        var elementCombo = new ThemedComboBox
        {
            DropDownStyle = ComboBoxStyle.DropDownList,
            Width = 120,
            AccessibleName = AccessibleNameFor(column, "active element"),
            Margin = new Padding(4, 3, 12, 3)
        };
        elementCombo.Items.Add(pair.FirstElement);
        elementCombo.Items.Add(pair.SecondElement);
        elementCombo.SelectedIndexChanged += (_, _) => OnElementChanged(column);
        _elements[column] = elementCombo;
        fieldsRow.Controls.Add(CreateFieldGroup("Active element", elementCombo));

        WireField(fieldsRow, "Current (0-127)", _current[column], AccessibleNameFor(column, "current level"));
        WireField(fieldsRow, "Max (0-255)", _max[column], AccessibleNameFor(column, "max level"));
        WireField(fieldsRow, "Mask (0-255)", _mask[column], AccessibleNameFor(column, "spell mask"));
        _mask[column].ValueChanged += (_, _) => OnMaskChanged(column);
        _current[column].ValueChanged += (_, _) => OnValueChanged();
        _max[column].ValueChanged += (_, _) => OnValueChanged();

        var spellHeader = new FlowLayoutPanel
        {
            AutoSize = true,
            AutoSizeMode = AutoSizeMode.GrowAndShrink,
            WrapContents = false,
            Margin = new Padding(0, 0, 0, 4)
        };
        _spellTitles[column] = new Label
        {
            AutoSize = true,
            Margin = new Padding(4, 5, 12, 0)
        };
        spellHeader.Controls.Add(_spellTitles[column]);
        var allButton = new ThemedButton
        {
            Text = "All",
            AutoSize = true,
            MinimumSize = new Size(52, 28),
            Margin = new Padding(0, 0, 6, 0),
            UseVisualStyleBackColor = true,
            AccessibleName = AccessibleNameFor(column, "check all spells")
        };
        allButton.Click += (_, _) => ApplyMask(column, 0xFF);
        var noneButton = new ThemedButton
        {
            Text = "None",
            AutoSize = true,
            MinimumSize = new Size(52, 28),
            Margin = new Padding(0, 0, 6, 0),
            UseVisualStyleBackColor = true,
            AccessibleName = AccessibleNameFor(column, "clear all spells")
        };
        noneButton.Click += (_, _) => ApplyMask(column, 0);
        spellHeader.Controls.Add(allButton);
        spellHeader.Controls.Add(noneButton);

        var spellPanel = new FlowLayoutPanel
        {
            AutoSize = true,
            AutoSizeMode = AutoSizeMode.GrowAndShrink,
            WrapContents = true,
            MaximumSize = new Size(540, 0),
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
            check.CheckedChanged += (_, _) => OnSpellChanged(column);
            checks[bit] = check;
            spellPanel.Controls.Add(check);
        }
        _spellChecks[column] = checks;

        layout.Controls.Add(fieldsRow, 0, 1);
        layout.Controls.Add(spellHeader, 0, 2);
        layout.Controls.Add(spellPanel, 0, 3);
        group.Controls.Add(layout);
        return group;
    }

    private string AccessibleNameFor(int column, string suffix)
    {
        return $"{_accessiblePrefix}Column {column + 1} {suffix}";
    }

    private static FlowLayoutPanel CreateFieldGroup(string labelText, Control input)
    {
        var group = new FlowLayoutPanel
        {
            AutoSize = true,
            AutoSizeMode = AutoSizeMode.GrowAndShrink,
            WrapContents = false,
            Margin = new Padding(0),
            Padding = new Padding(0)
        };
        group.Controls.Add(new Label
        {
            Text = labelText,
            AutoSize = true,
            Margin = new Padding(4, 6, 4, 3)
        });
        group.Controls.Add(input);
        return group;
    }

    private static void WireField(FlowLayoutPanel container, string labelText, NumericUpDown input, string accessibleName)
    {
        input.Width = 90;
        input.AccessibleName = accessibleName;
        input.Margin = new Padding(4, 3, 12, 3);
        container.Controls.Add(CreateFieldGroup(labelText, input));
    }

    private static NumericUpDown[] CreateInputs(decimal minimum, decimal maximum)
    {
        var result = new NumericUpDown[SaveLayout.MagicColumnCount];
        for (var index = 0; index < result.Length; index += 1)
        {
            result[index] = new NumericUpDown
            {
                Minimum = minimum,
                Maximum = maximum,
                Width = 90,
                TextAlign = HorizontalAlignment.Right,
                ThousandsSeparator = false
            };
        }
        return result;
    }

    private void OnElementChanged(int column)
    {
        if (_updating)
        {
            return;
        }
        WithUpdating(() => UpdateColumnSpells(
            column,
            (int)Math.Clamp(_elements[column].SelectedIndex, 0, 1),
            (int)_mask[column].Value));
        ColumnsChanged?.Invoke(this, EventArgs.Empty);
    }

    private void OnMaskChanged(int column)
    {
        if (_updating)
        {
            return;
        }
        WithUpdating(() => UpdateColumnSpells(
            column,
            (int)Math.Clamp(_elements[column].SelectedIndex, 0, 1),
            (int)_mask[column].Value));
        ColumnsChanged?.Invoke(this, EventArgs.Empty);
    }

    private void OnValueChanged()
    {
        if (_updating)
        {
            return;
        }
        ColumnsChanged?.Invoke(this, EventArgs.Empty);
    }

    private void OnSpellChanged(int column)
    {
        if (_updating)
        {
            return;
        }
        var mask = 0;
        var checks = _spellChecks[column];
        for (var bit = 0; bit < checks.Length; bit += 1)
        {
            if (checks[bit].Checked)
            {
                mask |= 1 << bit;
            }
        }
        WithUpdating(() => _mask[column].Value = mask);
        ColumnsChanged?.Invoke(this, EventArgs.Empty);
    }

    private void ApplyMask(int column, int mask)
    {
        if (_updating)
        {
            return;
        }
        WithUpdating(() =>
        {
            _mask[column].Value = mask;
            UpdateColumnSpells(
                column,
                (int)Math.Clamp(_elements[column].SelectedIndex, 0, 1),
                mask);
        });
        ColumnsChanged?.Invoke(this, EventArgs.Empty);
    }

    private void UpdateColumnSpells(int column, int stored, int mask)
    {
        var element = SaveCatalog.ElementForColumn(column, stored);
        _spellTitles[column].Text = $"{element.Name} spells";
        var checks = _spellChecks[column];
        for (var bit = 0; bit < checks.Length; bit += 1)
        {
            var spell = element.Spells[bit];
            var check = checks[bit];
            check.Text = $"0x{spell.BitMask:X2} {spell.Name}";
            check.AccessibleName = $"{_accessiblePrefix}Column {column + 1} {element.Name} bit {spell.Bit}: {spell.Name}";
            check.Checked = (mask & spell.BitMask) != 0;
        }
    }

    private void WithUpdating(Action action)
    {
        var previous = _updating;
        _updating = true;
        try
        {
            action();
        }
        finally
        {
            _updating = previous;
        }
    }
}
