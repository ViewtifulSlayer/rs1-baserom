using System.ComponentModel;
using Rs1SaveEditor.Core;

namespace Rs1SaveEditor.WinForms;

/// <summary>
/// Searchable item dropdown matching the Node editor's item picker: free-text search over
/// ID, English name and Japanese name; a coarse category filter; a live match count; and a
/// pinned "(current)" entry whenever the selected item is not part of the filtered result.
/// </summary>
public sealed class ItemPickerControl : UserControl
{
    public const int PickerWidth = 460;
    public const int PickerHeight = 58;
    public const string AllCategoriesId = "all";

    private readonly TextBox _search = new();
    private readonly ComboBox _category = new ThemedComboBox();
    private readonly Label _count = new();
    private readonly ComboBox _itemSelect = new ThemedComboBox();
    private int _selectedItemId = 255;
    private bool _updating;

    public event EventHandler? SelectedItemChanged;

    public ItemPickerControl()
    {
        Size = new Size(PickerWidth, PickerHeight);
        Margin = new Padding(0);

        _search.Location = new Point(0, 4);
        _search.Width = 118;
        _search.PlaceholderText = "Search item or ID";
        _search.TextChanged += (_, _) =>
        {
            if (!_updating)
            {
                ApplyFilter();
            }
        };

        _category.Location = new Point(122, 2);
        _category.Width = 172;
        _category.DropDownWidth = 330;
        _category.DropDownStyle = ComboBoxStyle.DropDownList;
        _category.MaxDropDownItems = 12;
        _category.Items.Add(new CategoryOption(AllCategoriesId, "All categories"));
        foreach (var category in SaveCatalog.ItemCategories)
        {
            _category.Items.Add(new CategoryOption(category.Id, category.Label));
        }
        _category.SelectedIndex = 0;
        _category.SelectedIndexChanged += (_, _) =>
        {
            if (!_updating)
            {
                ApplyFilter();
            }
        };

        _count.AutoSize = true;
        _count.Location = new Point(300, 6);
        _count.ForeColor = SystemColors.GrayText;

        _itemSelect.Location = new Point(0, 30);
        _itemSelect.Width = PickerWidth - 2;
        _itemSelect.DropDownWidth = PickerWidth - 2;
        _itemSelect.DropDownStyle = ComboBoxStyle.DropDownList;
        _itemSelect.MaxDropDownItems = 24;
        _itemSelect.SelectedIndexChanged += (_, _) => HandleSelectionChanged();

        Controls.AddRange(new Control[] { _search, _category, _count, _itemSelect });
        ApplyFilter();
    }

    [Browsable(false)]
    [DesignerSerializationVisibility(DesignerSerializationVisibility.Hidden)]
    public int SelectedItemId
    {
        get => _selectedItemId;
        set
        {
            var clamped = Math.Clamp(value, 0, byte.MaxValue);
            if (_selectedItemId == clamped)
            {
                return;
            }
            _selectedItemId = clamped;
            ApplyFilter();
        }
    }

    [Browsable(false)]
    [DesignerSerializationVisibility(DesignerSerializationVisibility.Hidden)]
    public string CategoryId
    {
        get => _category.SelectedItem is CategoryOption option ? option.Id : AllCategoriesId;
        set
        {
            var target = AllCategoriesId;
            foreach (var category in SaveCatalog.ItemCategories)
            {
                if (string.Equals(category.Id, value, StringComparison.Ordinal))
                {
                    target = category.Id;
                    break;
                }
            }
            for (var index = 0; index < _category.Items.Count; index += 1)
            {
                if (_category.Items[index] is CategoryOption option && option.Id == target)
                {
                    if (_category.SelectedIndex != index)
                    {
                        _category.SelectedIndex = index;
                    }
                    return;
                }
            }
        }
    }

    [Browsable(false)]
    [DesignerSerializationVisibility(DesignerSerializationVisibility.Hidden)]
    public string SearchText
    {
        get => _search.Text;
        set => _search.Text = value ?? string.Empty;
    }

    public string MatchCountText => _count.Text;

    public IReadOnlyList<int> VisibleItemIds
    {
        get
        {
            var ids = new List<int>(_itemSelect.Items.Count);
            foreach (var item in _itemSelect.Items)
            {
                if (item is ItemOption option)
                {
                    ids.Add(option.Id);
                }
            }
            return ids;
        }
    }

    public string SelectedItemText => _itemSelect.SelectedItem?.ToString() ?? string.Empty;

    public void SetAccessibleLabels(string itemLabel)
    {
        _search.AccessibleName = $"{itemLabel} search";
        _category.AccessibleName = $"{itemLabel} category";
        _itemSelect.AccessibleName = itemLabel;
        _count.AccessibleName = $"{itemLabel} match count";
    }

    public void ResetFilter()
    {
        if (_search.Text.Length == 0 && _category.SelectedIndex == 0)
        {
            return;
        }
        _updating = true;
        try
        {
            _search.Text = string.Empty;
            if (_category.SelectedIndex != 0)
            {
                _category.SelectedIndex = 0;
            }
        }
        finally
        {
            _updating = false;
        }
        ApplyFilter();
    }

    private void ApplyFilter()
    {
        var tokens = _search.Text
            .Trim()
            .ToLowerInvariant()
            .Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries);
        var categoryId = CategoryId;
        var matches = new List<ItemEntryInfo>();
        foreach (var entry in SaveCatalog.ItemEntries)
        {
            if (categoryId != AllCategoriesId && !string.Equals(entry.Category, categoryId, StringComparison.Ordinal))
            {
                continue;
            }
            var matched = true;
            foreach (var token in tokens)
            {
                if (!entry.SearchText.Contains(token, StringComparison.Ordinal))
                {
                    matched = false;
                    break;
                }
            }
            if (matched)
            {
                matches.Add(entry);
            }
        }

        var options = new List<ItemOption>();
        var current = SaveCatalog.ItemEntryFor(_selectedItemId);
        if (current is not null && !matches.Any(entry => entry.Id == _selectedItemId))
        {
            options.Add(new ItemOption(current.Id, $"{current.Label} (current)"));
        }
        foreach (var entry in matches)
        {
            options.Add(new ItemOption(entry.Id, entry.Label));
        }
        if (options.Count == 0)
        {
            options.Add(new ItemOption(_selectedItemId, $"{_selectedItemId} (current)"));
        }

        _updating = true;
        try
        {
            _itemSelect.BeginUpdate();
            try
            {
                _itemSelect.Items.Clear();
                foreach (var option in options)
                {
                    _itemSelect.Items.Add(option);
                }
                var selectedIndex = options.FindIndex(option => option.Id == _selectedItemId);
                _itemSelect.SelectedIndex = selectedIndex >= 0 ? selectedIndex : 0;
            }
            finally
            {
                _itemSelect.EndUpdate();
            }
        }
        finally
        {
            _updating = false;
        }

        _count.Text = matches.Count == 0
            ? "No matches"
            : $"{matches.Count} match{(matches.Count == 1 ? string.Empty : "es")}";
    }

    private void HandleSelectionChanged()
    {
        if (_updating || _itemSelect.SelectedItem is not ItemOption option)
        {
            return;
        }
        if (option.Id == _selectedItemId)
        {
            return;
        }
        _selectedItemId = option.Id;
        SelectedItemChanged?.Invoke(this, EventArgs.Empty);
    }

    private sealed class CategoryOption
    {
        public CategoryOption(string id, string label)
        {
            Id = id;
            Label = label;
        }

        public string Id { get; }
        public string Label { get; }

        public override string ToString() => Label;
    }

    private sealed record ItemOption(int Id, string Label)
    {
        public override string ToString() => Label;
    }
}
