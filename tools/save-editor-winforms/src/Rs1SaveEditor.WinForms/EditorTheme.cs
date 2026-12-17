using System.Drawing;
using System.Runtime.CompilerServices;
using System.Windows.Forms;

namespace Rs1SaveEditor.WinForms;

internal enum EditorTheme
{
    Light,
    Dark
}

internal sealed class ThemePalette
{
    public bool IsDark { get; private init; }
    public Color AppBackground { get; private init; }
    public Color SurfaceBackground { get; private init; }
    public Color GroupBackground { get; private init; }
    public Color FilePanelBackground { get; private init; }
    public Color Text { get; private init; }
    public Color MutedText { get; private init; }
    public Color WarningText { get; private init; }
    public Color InputBackground { get; private init; }
    public Color InputForeground { get; private init; }
    public Color InputBorder { get; private init; }
    public Color ButtonBackground { get; private init; }
    public Color ButtonForeground { get; private init; }
    public Color ButtonHoverBackground { get; private init; }
    public Color ButtonPressedBackground { get; private init; }
    public Color ButtonBorder { get; private init; }
    public Color SelectionBackground { get; private init; }
    public Color SelectionForeground { get; private init; }
    public Color Border { get; private init; }
    public Color ListBackground { get; private init; }
    public Color GridBackground { get; private init; }
    public Color GridForeground { get; private init; }
    public Color GridHeaderBackground { get; private init; }
    public Color GridHeaderForeground { get; private init; }
    public Color GridLine { get; private init; }
    public Color InfoBackground { get; private init; }
    public Color InfoForeground { get; private init; }
    public Color TabBarBackground { get; private init; }
    public Color TabSelectedBackground { get; private init; }
    public Color TabUnselectedText { get; private init; }

    public static ThemePalette Light { get; } = new()
    {
        IsDark = false,
        AppBackground = SystemColors.Control,
        SurfaceBackground = SystemColors.Control,
        GroupBackground = SystemColors.Control,
        FilePanelBackground = SystemColors.ControlLight,
        Text = SystemColors.ControlText,
        MutedText = SystemColors.GrayText,
        WarningText = Color.DarkRed,
        InputBackground = SystemColors.Window,
        InputForeground = SystemColors.WindowText,
        InputBorder = SystemColors.ControlDark,
        ButtonBackground = SystemColors.Control,
        ButtonForeground = SystemColors.ControlText,
        ButtonHoverBackground = SystemColors.ControlLight,
        ButtonPressedBackground = SystemColors.ControlDark,
        ButtonBorder = SystemColors.ControlDark,
        SelectionBackground = SystemColors.Highlight,
        SelectionForeground = SystemColors.HighlightText,
        Border = SystemColors.ControlDark,
        ListBackground = SystemColors.Window,
        GridBackground = SystemColors.Window,
        GridForeground = SystemColors.WindowText,
        GridHeaderBackground = SystemColors.Control,
        GridHeaderForeground = SystemColors.ControlText,
        GridLine = SystemColors.ControlDark,
        InfoBackground = SystemColors.Info,
        InfoForeground = SystemColors.InfoText,
        TabBarBackground = SystemColors.Control,
        TabSelectedBackground = SystemColors.Control,
        TabUnselectedText = SystemColors.ControlText
    };

    public static ThemePalette Dark { get; } = new()
    {
        IsDark = true,
        AppBackground = Color.FromArgb(0x11, 0x16, 0x1D),
        SurfaceBackground = Color.FromArgb(0x19, 0x21, 0x2B),
        GroupBackground = Color.FromArgb(0x1B, 0x24, 0x30),
        FilePanelBackground = Color.FromArgb(0x20, 0x2B, 0x38),
        Text = Color.FromArgb(0xE6, 0xED, 0xF5),
        MutedText = Color.FromArgb(0x9A, 0xA8, 0xBA),
        WarningText = Color.FromArgb(0xFF, 0x94, 0x94),
        InputBackground = Color.FromArgb(0x12, 0x1A, 0x24),
        InputForeground = Color.FromArgb(0xE6, 0xED, 0xF5),
        InputBorder = Color.FromArgb(0x3A, 0x48, 0x5A),
        ButtonBackground = Color.FromArgb(0x20, 0x2B, 0x38),
        ButtonForeground = Color.FromArgb(0xE6, 0xED, 0xF5),
        ButtonHoverBackground = Color.FromArgb(0x29, 0x37, 0x47),
        ButtonPressedBackground = Color.FromArgb(0x1E, 0x2D, 0x45),
        ButtonBorder = Color.FromArgb(0x3A, 0x48, 0x5A),
        SelectionBackground = Color.FromArgb(0x2F, 0x5A, 0xA6),
        SelectionForeground = Color.White,
        Border = Color.FromArgb(0x2D, 0x39, 0x48),
        ListBackground = Color.FromArgb(0x12, 0x1A, 0x24),
        GridBackground = Color.FromArgb(0x15, 0x1D, 0x27),
        GridForeground = Color.FromArgb(0xE6, 0xED, 0xF5),
        GridHeaderBackground = Color.FromArgb(0x22, 0x2E, 0x3D),
        GridHeaderForeground = Color.FromArgb(0xE6, 0xED, 0xF5),
        GridLine = Color.FromArgb(0x2D, 0x39, 0x48),
        InfoBackground = Color.FromArgb(0x3A, 0x2B, 0x12),
        InfoForeground = Color.FromArgb(0xF0, 0xB4, 0x5B),
        TabBarBackground = Color.FromArgb(0x11, 0x16, 0x1D),
        TabSelectedBackground = Color.FromArgb(0x19, 0x21, 0x2B),
        TabUnselectedText = Color.FromArgb(0x9A, 0xA8, 0xBA)
    };
}

public sealed class ThemeSettings
{
    private const string StoredDark = "dark";
    private const string StoredLight = "light";
    private readonly string _storagePath;

    public ThemeSettings(string? storagePath = null)
    {
        _storagePath = string.IsNullOrWhiteSpace(storagePath)
            ? Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "Rs1SaveEditor",
                "theme.txt")
            : storagePath;
    }

    internal EditorTheme LoadTheme()
    {
        return ReadStoredTheme() ?? DetectSystemTheme();
    }

    internal void SaveTheme(EditorTheme theme)
    {
        try
        {
            var directory = Path.GetDirectoryName(_storagePath);
            if (!string.IsNullOrEmpty(directory))
            {
                Directory.CreateDirectory(directory);
            }
            File.WriteAllText(_storagePath, theme == EditorTheme.Dark ? StoredDark : StoredLight);
        }
        catch (Exception)
        {
            // Theme still applies for this run when the preference cannot be saved.
        }
    }

    private EditorTheme? ReadStoredTheme()
    {
        try
        {
            if (!File.Exists(_storagePath))
            {
                return null;
            }
            var value = File.ReadAllText(_storagePath).Trim().ToLowerInvariant();
            return value switch
            {
                StoredDark => EditorTheme.Dark,
                StoredLight => EditorTheme.Light,
                _ => null
            };
        }
        catch (Exception)
        {
            return null;
        }
    }

    private static EditorTheme DetectSystemTheme()
    {
        try
        {
            return Application.SystemColorMode == SystemColorMode.Dark
                ? EditorTheme.Dark
                : EditorTheme.Light;
        }
        catch (Exception)
        {
            return EditorTheme.Light;
        }
    }
}

internal enum ThemeTextRole
{
    Default,
    Muted,
    Warning,
    Info
}

internal enum ThemeSurfaceRole
{
    Default,
    FilePanel
}

internal sealed class ThemeMetadata
{
    public bool Classified { get; set; }
    public ThemeTextRole TextRole { get; set; }
    public ThemeSurfaceRole SurfaceRole { get; set; }
    public BorderStyle OriginalBorderStyle { get; set; } = BorderStyle.Fixed3D;
}

internal static class ThemeManager
{
    private static readonly ConditionalWeakTable<Control, ThemeMetadata> Metadata = new();

    internal static void Apply(Control root, ThemePalette palette)
    {
        ArgumentNullException.ThrowIfNull(root);
        ArgumentNullException.ThrowIfNull(palette);
        root.SuspendLayout();
        try
        {
            ApplyControl(root, palette, palette.AppBackground);
        }
        finally
        {
            root.ResumeLayout(performLayout: true);
        }
        root.Invalidate(invalidateChildren: true);
        root.Refresh();
    }

    private static void ApplyControl(Control control, ThemePalette palette, Color inheritedBackground)
    {
        var metadata = Metadata.GetOrCreateValue(control);
        if (!metadata.Classified)
        {
            Classify(control, metadata);
            metadata.Classified = true;
        }

        var background = inheritedBackground;
        if (control is Form form)
        {
            background = palette.AppBackground;
            form.BackColor = background;
            form.ForeColor = palette.Text;
        }
        else if (control is ThemedTabControl themedTabs)
        {
            background = palette.TabBarBackground;
            themedTabs.ApplyTheme(palette);
        }
        else if (control is TabControl tabs)
        {
            background = palette.TabBarBackground;
            tabs.BackColor = background;
            tabs.ForeColor = palette.Text;
        }
        else if (control is ThemedTabPage themedPage)
        {
            background = palette.SurfaceBackground;
            themedPage.BackColor = background;
            themedPage.ForeColor = palette.Text;
        }
        else if (control is TabPage page)
        {
            background = palette.SurfaceBackground;
            page.UseVisualStyleBackColor = false;
            page.BackColor = background;
            page.ForeColor = palette.Text;
        }
        else if (control is ThemedGroupBox themedGroup)
        {
            background = palette.GroupBackground;
            themedGroup.BackColor = background;
            themedGroup.ForeColor = palette.Text;
            themedGroup.ApplyTheme(palette);
        }
        else if (control is GroupBox group)
        {
            background = palette.GroupBackground;
            group.BackColor = background;
            group.ForeColor = palette.Text;
        }
        else if (control is ThemedListView themedList)
        {
            background = palette.ListBackground;
            themedList.ApplyTheme(palette);
        }
        else if (control is ListView list)
        {
            background = palette.ListBackground;
            list.BackColor = background;
            list.ForeColor = palette.Text;
        }
        else if (control is DataGridView grid)
        {
            ApplyDataGridView(grid, palette);
        }
        else if (control is ThemedComboBox themedCombo)
        {
            themedCombo.ApplyTheme(palette);
        }
        else if (control is ComboBox combo)
        {
            combo.BackColor = palette.InputBackground;
            combo.ForeColor = palette.InputForeground;
        }
        else if (control is TextBox textBox)
        {
            textBox.BackColor = palette.InputBackground;
            textBox.ForeColor = palette.InputForeground;
            textBox.BorderStyle = palette.IsDark ? BorderStyle.FixedSingle : metadata.OriginalBorderStyle;
        }
        else if (control is NumericUpDown numeric)
        {
            numeric.BackColor = palette.InputBackground;
            numeric.ForeColor = palette.InputForeground;
            numeric.BorderStyle = palette.IsDark ? BorderStyle.FixedSingle : metadata.OriginalBorderStyle;
        }
        else if (control is ThemedButton themedButton)
        {
            ApplyButton(themedButton, palette);
            themedButton.ApplyTheme(palette);
        }
        else if (control is Button button)
        {
            ApplyButton(button, palette);
        }
        else if (control is CheckBox checkBox)
        {
            ApplyCheckBox(checkBox, palette, metadata, background);
        }
        else if (control is Label label)
        {
            ApplyLabel(label, palette, metadata, background);
        }
        else if (control is Panel or UserControl)
        {
            if (metadata.SurfaceRole == ThemeSurfaceRole.FilePanel)
            {
                background = palette.FilePanelBackground;
            }
            control.BackColor = background;
            control.ForeColor = palette.Text;
        }
        else
        {
            control.ForeColor = palette.Text;
        }

        if (control is Form or Panel or GroupBox or TabControl or UserControl)
        {
            foreach (Control child in control.Controls)
            {
                ApplyControl(child, palette, background);
            }
        }
    }

    private static void Classify(Control control, ThemeMetadata metadata)
    {
        if (control is Label or CheckBox)
        {
            if (control.BackColor.ToArgb() == SystemColors.Info.ToArgb())
            {
                metadata.TextRole = ThemeTextRole.Info;
            }
            else if (control.ForeColor.ToArgb() == Color.DarkRed.ToArgb())
            {
                metadata.TextRole = ThemeTextRole.Warning;
            }
            else if (control.ForeColor.ToArgb() == SystemColors.GrayText.ToArgb())
            {
                metadata.TextRole = ThemeTextRole.Muted;
            }
            else
            {
                metadata.TextRole = ThemeTextRole.Default;
            }
        }
        else if (control is TextBox textBox)
        {
            metadata.OriginalBorderStyle = textBox.BorderStyle;
        }
        else if (control is NumericUpDown numeric)
        {
            metadata.OriginalBorderStyle = numeric.BorderStyle;
        }
        else if (control is Panel or UserControl)
        {
            if (control.BackColor.ToArgb() == SystemColors.ControlLight.ToArgb())
            {
                metadata.SurfaceRole = ThemeSurfaceRole.FilePanel;
            }
        }
    }

    private static void ApplyLabel(Label label, ThemePalette palette, ThemeMetadata metadata, Color background)
    {
        label.ForeColor = metadata.TextRole switch
        {
            ThemeTextRole.Muted => palette.MutedText,
            ThemeTextRole.Warning => palette.WarningText,
            ThemeTextRole.Info => palette.InfoForeground,
            _ => palette.Text
        };
        label.BackColor = metadata.TextRole == ThemeTextRole.Info
            ? palette.InfoBackground
            : background;
    }

    private static void ApplyCheckBox(CheckBox checkBox, ThemePalette palette, ThemeMetadata metadata, Color background)
    {
        checkBox.ForeColor = metadata.TextRole switch
        {
            ThemeTextRole.Muted => palette.MutedText,
            ThemeTextRole.Warning => palette.WarningText,
            _ => palette.Text
        };
        checkBox.BackColor = background;
    }

    private static void ApplyButton(Button button, ThemePalette palette)
    {
        if (palette.IsDark)
        {
            button.UseVisualStyleBackColor = false;
            button.FlatStyle = FlatStyle.Flat;
            button.BackColor = palette.ButtonBackground;
            button.ForeColor = palette.ButtonForeground;
            button.FlatAppearance.BorderSize = 1;
            button.FlatAppearance.BorderColor = palette.ButtonBorder;
            button.FlatAppearance.MouseOverBackColor = palette.ButtonHoverBackground;
            button.FlatAppearance.MouseDownBackColor = palette.ButtonPressedBackground;
        }
        else
        {
            button.FlatStyle = FlatStyle.Standard;
            button.BackColor = palette.ButtonBackground;
            button.ForeColor = palette.ButtonForeground;
            button.UseVisualStyleBackColor = true;
        }
    }

    private static void ApplyDataGridView(DataGridView grid, ThemePalette palette)
    {
        grid.EnableHeadersVisualStyles = false;
        grid.BackgroundColor = palette.GridBackground;
        grid.GridColor = palette.GridLine;
        grid.DefaultCellStyle.BackColor = palette.GridBackground;
        grid.DefaultCellStyle.ForeColor = palette.GridForeground;
        grid.DefaultCellStyle.SelectionBackColor = palette.SelectionBackground;
        grid.DefaultCellStyle.SelectionForeColor = palette.SelectionForeground;
        grid.ColumnHeadersDefaultCellStyle.BackColor = palette.GridHeaderBackground;
        grid.ColumnHeadersDefaultCellStyle.ForeColor = palette.GridHeaderForeground;
        grid.ColumnHeadersDefaultCellStyle.SelectionBackColor = palette.GridHeaderBackground;
        grid.ColumnHeadersDefaultCellStyle.SelectionForeColor = palette.GridHeaderForeground;
        grid.RowHeadersDefaultCellStyle.BackColor = palette.GridHeaderBackground;
        grid.RowHeadersDefaultCellStyle.ForeColor = palette.GridHeaderForeground;
    }
}
