using System.Drawing;
using System.Windows.Forms;

namespace Rs1SaveEditor.WinForms;

internal sealed class ThemedGroupBox : GroupBox
{
    private ThemePalette _palette = ThemePalette.Light;

    public ThemedGroupBox()
    {
        SetStyle(
            ControlStyles.UserPaint
            | ControlStyles.AllPaintingInWmPaint
            | ControlStyles.OptimizedDoubleBuffer
            | ControlStyles.ResizeRedraw,
            true);
    }

    internal void ApplyTheme(ThemePalette palette)
    {
        _palette = palette;
        Invalidate();
    }

    protected override void OnLayout(LayoutEventArgs levent)
    {
        base.OnLayout(levent);
        if (Controls.Count != 1 || Controls[0].Dock != DockStyle.None)
        {
            return;
        }
        var location = DisplayRectangle.Location;
        if (Controls[0].Location != location)
        {
            Controls[0].Location = location;
        }
    }

    public override Size GetPreferredSize(Size proposedSize)
    {
        var preferred = base.GetPreferredSize(proposedSize);
        if (Controls.Count == 1 && Controls[0].Dock == DockStyle.None)
        {
            var child = Controls[0];
            preferred.Width = Math.Max(preferred.Width, child.Width + Padding.Horizontal + 4);
            preferred.Height = Math.Max(preferred.Height, child.Height + Font.Height + Padding.Vertical + 8);
        }
        return preferred;
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        if (!_palette.IsDark)
        {
            base.OnPaint(e);
            return;
        }

        e.Graphics.Clear(BackColor);
        var captionHeight = Font.Height;
        var borderTop = Math.Max(1, captionHeight / 2);
        var borderRect = new Rectangle(0, borderTop, Width - 1, Height - borderTop - 1);
        using (var borderPen = new Pen(_palette.Border))
        {
            e.Graphics.DrawRectangle(borderPen, borderRect);
        }

        if (string.IsNullOrEmpty(Text))
        {
            return;
        }

        var textSize = TextRenderer.MeasureText(
            e.Graphics,
            Text,
            Font,
            new Size(Math.Max(0, Width - 16), captionHeight),
            TextFormatFlags.NoPrefix);
        var captionRect = new Rectangle(8, 0, Math.Min(Width - 8, textSize.Width + 2), captionHeight);
        using (var captionBrush = new SolidBrush(_palette.GroupBackground))
        {
            e.Graphics.FillRectangle(captionBrush, captionRect);
        }
        TextRenderer.DrawText(
            e.Graphics,
            Text,
            Font,
            new Point(8, 0),
            _palette.Text,
            TextFormatFlags.NoPrefix);
    }
}

internal sealed class ThemedTabPage : Panel
{
    public ThemedTabPage(string text)
    {
        Text = text;
    }
}

internal sealed class ThemedTabPageCollection : IReadOnlyList<ThemedTabPage>
{
    private readonly ThemedTabControl _owner;
    private readonly List<ThemedTabPage> _pages = [];

    internal ThemedTabPageCollection(ThemedTabControl owner)
    {
        _owner = owner;
    }

    public int Count => _pages.Count;
    public ThemedTabPage this[int index] => _pages[index];

    public void Add(ThemedTabPage page)
    {
        ArgumentNullException.ThrowIfNull(page);
        if (page.Parent is not null)
        {
            throw new ArgumentException("The tab page already has a parent.", nameof(page));
        }
        _pages.Add(page);
        _owner.AddPage(page);
    }

    public void AddRange(IEnumerable<ThemedTabPage> pages)
    {
        ArgumentNullException.ThrowIfNull(pages);
        foreach (var page in pages)
        {
            Add(page);
        }
    }

    public IEnumerator<ThemedTabPage> GetEnumerator() => _pages.GetEnumerator();

    System.Collections.IEnumerator System.Collections.IEnumerable.GetEnumerator() => GetEnumerator();
}

internal sealed class ThemedTabControl : Panel
{
    private readonly ThemedTabPageCollection _pages;
    private ThemePalette _palette = ThemePalette.Light;
    private int _selectedIndex = -1;

    public ThemedTabControl()
    {
        _pages = new ThemedTabPageCollection(this);
        SetStyle(
            ControlStyles.UserPaint
            | ControlStyles.AllPaintingInWmPaint
            | ControlStyles.OptimizedDoubleBuffer
            | ControlStyles.ResizeRedraw,
            true);
    }

    [System.ComponentModel.Browsable(false)]
    [System.ComponentModel.DesignerSerializationVisibility(System.ComponentModel.DesignerSerializationVisibility.Hidden)]
    public ThemedTabPageCollection TabPages => _pages;

    [System.ComponentModel.Browsable(false)]
    [System.ComponentModel.DesignerSerializationVisibility(System.ComponentModel.DesignerSerializationVisibility.Hidden)]
    public int SelectedIndex
    {
        get => _selectedIndex;
        set
        {
            var next = _pages.Count == 0 ? -1 : Math.Clamp(value, 0, _pages.Count - 1);
            if (_selectedIndex == next)
            {
                return;
            }
            _selectedIndex = next;
            UpdatePageVisibility();
            Invalidate();
        }
    }

    internal void ApplyTheme(ThemePalette palette)
    {
        _palette = palette;
        BackColor = palette.SurfaceBackground;
        ForeColor = palette.Text;
        Invalidate(true);
    }

    internal void AddPage(ThemedTabPage page)
    {
        Controls.Add(page);
        if (_selectedIndex < 0)
        {
            _selectedIndex = 0;
        }
        UpdatePageVisibility();
        LayoutPages();
        Invalidate();
    }

    protected override void OnLayout(LayoutEventArgs levent)
    {
        base.OnLayout(levent);
        LayoutPages();
    }

    protected override void OnMouseClick(MouseEventArgs e)
    {
        base.OnMouseClick(e);
        if (e.Button != MouseButtons.Left)
        {
            return;
        }
        var headerHeight = HeaderHeight;
        if (e.Y >= headerHeight)
        {
            return;
        }
        var x = 0;
        for (var index = 0; index < _pages.Count; index += 1)
        {
            var width = TabWidth(_pages[index].Text);
            if (e.X >= x && e.X < x + width)
            {
                SelectedIndex = index;
                return;
            }
            x += width;
        }
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        var headerHeight = HeaderHeight;
        var borderRect = new Rectangle(0, headerHeight, Width - 1, Math.Max(0, Height - headerHeight - 1));
        using (var surfaceBrush = new SolidBrush(_palette.SurfaceBackground))
        {
            e.Graphics.FillRectangle(surfaceBrush, ClientRectangle);
        }
        using (var stripBrush = new SolidBrush(_palette.TabBarBackground))
        {
            e.Graphics.FillRectangle(stripBrush, 0, 0, Width, headerHeight);
        }

        var tabX = 0;
        using var borderPen = new Pen(_palette.Border);
        for (var index = 0; index < _pages.Count; index += 1)
        {
            var page = _pages[index];
            var width = TabWidth(page.Text);
            if (index != _selectedIndex)
            {
                var tabRect = new Rectangle(tabX, 3, width, headerHeight - 3);
                using (var tabBrush = new SolidBrush(_palette.TabBarBackground))
                {
                    e.Graphics.FillRectangle(tabBrush, tabRect);
                }
                e.Graphics.DrawLine(borderPen, tabRect.Left, tabRect.Top, tabRect.Right - 1, tabRect.Top);
                e.Graphics.DrawLine(borderPen, tabRect.Left, tabRect.Top, tabRect.Left, tabRect.Bottom - 1);
                e.Graphics.DrawLine(borderPen, tabRect.Right - 1, tabRect.Top, tabRect.Right - 1, tabRect.Bottom - 1);
                DrawTabText(e.Graphics, page.Text, tabRect, _palette.TabUnselectedText, _palette.TabBarBackground);
            }
            tabX += width;
        }

        e.Graphics.DrawRectangle(borderPen, borderRect);

        tabX = 0;
        for (var index = 0; index < _pages.Count; index += 1)
        {
            var page = _pages[index];
            var width = TabWidth(page.Text);
            if (index == _selectedIndex)
            {
                var tabRect = new Rectangle(tabX, 2, width, headerHeight - 1);
                using (var selectedBrush = new SolidBrush(_palette.TabSelectedBackground))
                {
                    e.Graphics.FillRectangle(selectedBrush, tabRect);
                }
                e.Graphics.DrawLine(borderPen, tabRect.Left, tabRect.Top, tabRect.Right - 1, tabRect.Top);
                e.Graphics.DrawLine(borderPen, tabRect.Left, tabRect.Top, tabRect.Left, tabRect.Bottom);
                e.Graphics.DrawLine(borderPen, tabRect.Right - 1, tabRect.Top, tabRect.Right - 1, tabRect.Bottom);
                DrawTabText(e.Graphics, page.Text, tabRect, _palette.Text, _palette.TabSelectedBackground);
            }
            tabX += width;
        }
    }

    private int HeaderHeight => Math.Max(26, Font.Height + 10);

    private int TabWidth(string text)
    {
        var measured = TextRenderer.MeasureText(
            text,
            Font,
            new Size(int.MaxValue, HeaderHeight),
            TextFormatFlags.SingleLine | TextFormatFlags.NoPrefix);
        return Math.Max(64, measured.Width + 24);
    }

    private void DrawTabText(Graphics graphics, string text, Rectangle bounds, Color foreground, Color background)
    {
        TextRenderer.DrawText(
            graphics,
            text,
            Font,
            bounds,
            foreground,
            background,
            TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.EndEllipsis | TextFormatFlags.NoPrefix);
    }

    private void UpdatePageVisibility()
    {
        for (var index = 0; index < _pages.Count; index += 1)
        {
            _pages[index].Visible = index == _selectedIndex;
        }
    }

    private void LayoutPages()
    {
        var headerHeight = HeaderHeight;
        var contentRect = new Rectangle(
            1,
            headerHeight + 1,
            Math.Max(0, Width - 2),
            Math.Max(0, Height - headerHeight - 2));
        foreach (var page in _pages)
        {
            page.Bounds = contentRect;
        }
    }
}

internal sealed class ThemedComboBox : ComboBox
{
    private ThemePalette _palette = ThemePalette.Light;

    public ThemedComboBox()
    {
        DrawMode = DrawMode.OwnerDrawFixed;
        FlatStyle = FlatStyle.Flat;
    }

    internal void ApplyTheme(ThemePalette palette)
    {
        _palette = palette;
        BackColor = palette.InputBackground;
        ForeColor = palette.InputForeground;
        Invalidate();
    }

    protected override void OnDrawItem(DrawItemEventArgs e)
    {
        if (e.Index < 0)
        {
            return;
        }

        var selected = (e.State & DrawItemState.Selected) != 0;
        var editing = (e.State & DrawItemState.ComboBoxEdit) != 0;
        var background = selected && !editing ? _palette.SelectionBackground : _palette.InputBackground;
        var foreground = !Enabled
            ? _palette.MutedText
            : selected && !editing
                ? _palette.SelectionForeground
                : _palette.InputForeground;
        using (var brush = new SolidBrush(background))
        {
            e.Graphics.FillRectangle(brush, e.Bounds);
        }

        var textBounds = new Rectangle(e.Bounds.X + 4, e.Bounds.Y, Math.Max(0, e.Bounds.Width - 8), e.Bounds.Height);
        var text = e.Index >= 0 && e.Index < Items.Count ? GetItemText(Items[e.Index]) : string.Empty;
        TextRenderer.DrawText(
            e.Graphics,
            text,
            Font,
            textBounds,
            foreground,
            background,
            TextFormatFlags.Left | TextFormatFlags.VerticalCenter | TextFormatFlags.EndEllipsis | TextFormatFlags.NoPrefix);
    }
}

internal sealed class ThemedButton : Button
{
    private ThemePalette _palette = ThemePalette.Light;

    internal void ApplyTheme(ThemePalette palette)
    {
        _palette = palette;
        Invalidate();
    }

    protected override void OnPaint(PaintEventArgs pevent)
    {
        if (!_palette.IsDark || Enabled)
        {
            base.OnPaint(pevent);
            return;
        }

        var graphics = pevent.Graphics;
        using (var background = new SolidBrush(BackColor))
        {
            graphics.FillRectangle(background, ClientRectangle);
        }
        using (var border = new Pen(_palette.ButtonBorder))
        {
            graphics.DrawRectangle(border, 0, 0, Width - 1, Height - 1);
        }
        var flags = TextFormatFlags.VerticalCenter | TextFormatFlags.WordBreak | TextFormatFlags.NoPrefix;
        flags |= TextAlign switch
        {
            ContentAlignment.TopLeft or ContentAlignment.MiddleLeft or ContentAlignment.BottomLeft => TextFormatFlags.Left,
            ContentAlignment.TopCenter or ContentAlignment.MiddleCenter or ContentAlignment.BottomCenter => TextFormatFlags.HorizontalCenter,
            _ => TextFormatFlags.Right
        };
        var textBounds = new Rectangle(6, 0, Math.Max(0, Width - 12), Height);
        TextRenderer.DrawText(graphics, Text, Font, textBounds, _palette.MutedText, BackColor, flags);
    }
}

internal sealed class ThemedListView : ListView
{
    private ThemePalette _palette = ThemePalette.Light;
    private bool _fillLastColumn;
    private int _originalLastColumnWidth;
    private bool _adjustingLastColumn;

    internal void ApplyTheme(ThemePalette palette)
    {
        _palette = palette;
        BackColor = palette.ListBackground;
        ForeColor = palette.Text;
        OwnerDraw = palette.IsDark;
        if (palette.IsDark)
        {
            if (!_fillLastColumn && Columns.Count > 0)
            {
                _fillLastColumn = true;
                _originalLastColumnWidth = Columns[Columns.Count - 1].Width;
            }
            FillLastColumn();
        }
        else if (_fillLastColumn && Columns.Count > 0)
        {
            _fillLastColumn = false;
            SetLastColumnWidth(_originalLastColumnWidth);
        }
        Invalidate();
    }

    protected override void OnResize(EventArgs e)
    {
        base.OnResize(e);
        FillLastColumn();
    }

    protected override void OnHandleCreated(EventArgs e)
    {
        base.OnHandleCreated(e);
        FillLastColumn();
    }

    private void FillLastColumn()
    {
        if (_adjustingLastColumn || !_fillLastColumn || Columns.Count == 0)
        {
            return;
        }
        var used = 0;
        for (var index = 0; index < Columns.Count - 1; index += 1)
        {
            used += Columns[index].Width;
        }
        var available = ClientSize.Width - used - SystemInformation.VerticalScrollBarWidth;
        SetLastColumnWidth(Math.Max(60, available));
    }

    private void SetLastColumnWidth(int width)
    {
        var last = Columns[Columns.Count - 1];
        if (last.Width == width)
        {
            return;
        }
        _adjustingLastColumn = true;
        try
        {
            last.Width = width;
        }
        finally
        {
            _adjustingLastColumn = false;
        }
    }

    protected override void OnDrawColumnHeader(DrawListViewColumnHeaderEventArgs e)
    {
        if (!_palette.IsDark || e.Header is null)
        {
            base.OnDrawColumnHeader(e);
            return;
        }

        using (var brush = new SolidBrush(_palette.GridHeaderBackground))
        {
            e.Graphics.FillRectangle(brush, e.Bounds);
        }
        var textBounds = new Rectangle(e.Bounds.X + 5, e.Bounds.Y, Math.Max(0, e.Bounds.Width - 10), e.Bounds.Height);
        TextRenderer.DrawText(
            e.Graphics,
            e.Header.Text,
            Font,
            textBounds,
            _palette.GridHeaderForeground,
            _palette.GridHeaderBackground,
            TextFormatFlags.Left | TextFormatFlags.VerticalCenter | TextFormatFlags.EndEllipsis | TextFormatFlags.NoPrefix);
        using var borderPen = new Pen(_palette.Border);
        e.Graphics.DrawLine(borderPen, e.Bounds.Right - 1, e.Bounds.Top, e.Bounds.Right - 1, e.Bounds.Bottom - 1);
        e.Graphics.DrawLine(borderPen, e.Bounds.Left, e.Bounds.Bottom - 1, e.Bounds.Right - 1, e.Bounds.Bottom - 1);
    }

    protected override void OnDrawItem(DrawListViewItemEventArgs e)
    {
        if (!_palette.IsDark)
        {
            base.OnDrawItem(e);
            return;
        }

        var background = e.Item!.Selected ? _palette.SelectionBackground : _palette.ListBackground;
        using var brush = new SolidBrush(background);
        e.Graphics.FillRectangle(brush, e.Bounds);
    }

    protected override void OnDrawSubItem(DrawListViewSubItemEventArgs e)
    {
        if (!_palette.IsDark || e.SubItem is null)
        {
            base.OnDrawSubItem(e);
            return;
        }

        var background = e.Item!.Selected ? _palette.SelectionBackground : _palette.ListBackground;
        var foreground = e.Item.Selected ? _palette.SelectionForeground : _palette.Text;
        var textBounds = new Rectangle(e.Bounds.X + 5, e.Bounds.Y, Math.Max(0, e.Bounds.Width - 10), e.Bounds.Height);
        TextRenderer.DrawText(
            e.Graphics,
            e.SubItem.Text,
            Font,
            textBounds,
            foreground,
            background,
            TextFormatFlags.Left | TextFormatFlags.VerticalCenter | TextFormatFlags.EndEllipsis | TextFormatFlags.NoPrefix);
    }
}
