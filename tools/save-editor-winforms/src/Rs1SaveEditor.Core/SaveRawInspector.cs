namespace Rs1SaveEditor.Core;

public sealed record RawAnnotation(int Offset, int Length, string Label, string Detail);

/// <summary>
/// Builds the ordered annotations for the read-only Raw Bytes view. Offsets are relative to
/// the selected 0xA00-byte slot and match buildRawAnnotations in the Node editor. UI code
/// chunks each annotation into rows of up to 16 bytes.
/// </summary>
public static class SaveRawInspector
{
    public static IReadOnlyList<RawAnnotation> Build(ReadOnlySpan<byte> slot)
    {
        if (slot.Length != SaveLayout.SlotSize)
        {
            throw new SaveEditorException(
                SaveErrorCode.Validation,
                $"Slot must be exactly {SaveLayout.SlotSize} bytes (0x{SaveLayout.SlotSize:X}).");
        }
        var bytes = slot.ToArray();
        var annotations = new List<RawAnnotation>();
        void Add(int offset, int length, string label, string detail = "")
        {
            annotations.Add(new RawAnnotation(offset, length, label, detail));
        }

        for (var record = 0; record < SaveLayout.PartyRecordCount; record += 1)
        {
            var baseOffset = record * SaveLayout.RecordSize;
            var prefix = $"Character {record + 1}";
            var nameCodes = bytes.AsSpan(baseOffset, SaveLayout.NameLength).ToArray();
            var decodedName = SaveCatalog.DecodeName(nameCodes);
            Add(
                baseOffset,
                SaveLayout.NameLength,
                $"{prefix} name codes",
                decodedName.Length > 0 ? $"decoded: {decodedName}" : "(blank name bytes)");
            AddMemberAnnotations(annotations, bytes, baseOffset, prefix);
        }

        for (var template = 0; template < SaveLayout.TemplateCount; template += 1)
        {
            var bodyOffset = SaveLayout.TemplateOffset + template * SaveLayout.TemplateBodySize;
            AddMemberAnnotations(annotations, bytes, bodyOffset - SaveLayout.CharacterIdOffset, $"Template {template + 1}");
        }

        Add(
            SaveLayout.TemplatePaddingOffset,
            SaveLayout.GlobalOffset - SaveLayout.TemplatePaddingOffset,
            "Unused zero padding (0x07E4..0x07FF)",
            "Span of 28 bytes between template 23 and the global block; always 00 in audited saves and preserved on save.");

        Add(
            SaveLayout.FormationOffset,
            SaveLayout.FormationCount,
            "Formation cells (six members)",
            string.Join(", ", bytes.AsSpan(SaveLayout.FormationOffset, SaveLayout.FormationCount).ToArray()));
        Add(0x806, 2, "Gold", U16(bytes, 0x806).ToString());
        Add(0x808, 1, "Jewels", bytes[0x808].ToString());
        Add(0x809, 2, "Field-map word (current location)", SaveCatalog.FieldMapText(U16(bytes, 0x809)));
        Add(0x80B, 1, "Coordinate X (left/right)", bytes[0x80B].ToString());
        Add(0x80C, 1, "Coordinate Y (up/down)", bytes[0x80C].ToString());
        for (var vehicle = 0; vehicle < SaveLayout.VehicleRecordCount; vehicle += 1)
        {
            var baseOffset = SaveLayout.VehicleRecordsOffset + vehicle * 4;
            Add(
                baseOffset,
                4,
                $"Vehicle record {vehicle + 1}",
                $"{SaveCatalog.FieldMapText(U16(bytes, baseOffset))} at ({bytes[baseOffset + 2]}, {bytes[baseOffset + 3]})");
        }
        for (var startSlot = 0; startSlot < SaveLayout.InventorySlots; startSlot += 8)
        {
            var count = Math.Min(8, SaveLayout.InventorySlots - startSlot);
            var offset = SaveLayout.InventoryOffset + startSlot * 2;
            var items = new List<string>();
            for (var slotIndex = 0; slotIndex < count; slotIndex += 1)
            {
                var id = bytes[offset + slotIndex * 2];
                var qty = bytes[offset + slotIndex * 2 + 1];
                if (id != 255)
                {
                    items.Add($"slot {startSlot + slotIndex + 1}: {id} {SaveCatalog.RawItemName(id)} x{qty}");
                }
            }
            Add(
                offset,
                count * 2,
                $"Inventory slots {startSlot + 1}-{startSlot + count}",
                items.Count > 0 ? string.Join("; ", items) : "(all empty)");
        }
        Add(0x899, 4, "Constant FF padding ($1099-$109C)", "Always FF in all audited blocks; preserved.");
        Add(0x89D, 2, "Unlocked world maps", SaveCatalog.RegionSummary(U16(bytes, 0x89D)));
        Add(
            0x89F,
            SaveLayout.AreaConditionCount,
            "Location / area unlock bits (ten country bytes)",
            string.Join(" ", bytes.AsSpan(0x89F, SaveLayout.AreaConditionCount).ToArray().Select(value => $"{value:X2}")));
        Add(0x8A9, 0x8F9 - 0x8A9 + 1, "Opaque story/progress bytes ($10A9-$10F9)", "Varying state; semantics not mapped. Preserved.");
        Add(0x8FA, 1, "Saved scenario mirror", $"0x{bytes[0x8FA]:X2}");
        Add(0x8FB, 1, "Vehicle companion byte", $"0x{bytes[0x8FB]:X2}");
        Add(0x8FC, 1, "Current vehicle", $"{SaveCatalog.VehicleName(bytes[0x8FC])} (0x{bytes[0x8FC]:X2})");
        Add(0x8FD, 0x91C - 0x8FD + 1, "Opaque varying flags ($10FD-$111C)", "Preserved.");
        Add(0x91D, 2, "Previous field-map word", SaveCatalog.FieldMapText(U16(bytes, 0x91D)));
        Add(0x91F, 1, "Previous coordinate X", bytes[0x91F].ToString());
        Add(0x920, 1, "Previous coordinate Y", bytes[0x920].ToString());
        Add(0x921, 1, "Opaque byte ($1121)", $"0x{bytes[0x921]:X2}");
        var messageSpeed = bytes[0x922];
        Add(
            0x922,
            1,
            "Message speed",
            $"0x{messageSpeed:X2} (low nibble {messageSpeed & 0x0F}; high nibble 0x{messageSpeed & 0xF0:X2} preserved)");
        Add(0x923, 2, "Opaque bytes ($1123-$1124)", $"{bytes[0x923]:X2} {bytes[0x924]:X2}");
        Add(0x925, 2, "Event rank", U16(bytes, 0x925).ToString());
        var vehicleCoords = new List<string>();
        for (var vehicle = 0; vehicle < SaveLayout.VehicleRecordCount; vehicle += 1)
        {
            vehicleCoords.Add($"({bytes[0x927 + vehicle * 2]},{bytes[0x928 + vehicle * 2]})");
        }
        Add(0x927, 8, "Vehicle coordinate cache (4 x X,Y pairs)", string.Join(" ", vehicleCoords));
        Add(0x92F, 4, "Constant zero padding ($112F-$1132)", "Always 00 in all audited blocks; preserved.");
        Add(0x933, 48, "Map-symbol coordinates (24 x X,Y pairs)", "Often FF/00 sentinels; preserved.");
        Add(0x963, 0x983 - 0x963 + 1, "Opaque bit/flag state ($1163-$1183)", "Varying small values; semantics not mapped. Preserved.");
        Add(0x984, 0x99C - 0x984 + 1, "Constant zero padding ($1184-$119C)", "Always 00 in all audited blocks; preserved.");
        Add(SaveLayout.PartyCountOffset, 1, "Active party member count", $"{bytes[SaveLayout.PartyCountOffset]} of 6");
        Add(0x99E, 2, "Opaque bytes ($119E-$119F)", $"{bytes[0x99E]:X2} {bytes[0x99F]:X2}");
        var facingSpeed = bytes[0x9A0];
        Add(
            0x9A0,
            1,
            "Facing and speed byte",
            $"0x{facingSpeed:X2} (facing {(facingSpeed >> 4) & 0x03}, speed {facingSpeed & 0x0F}, upper bits 0x{facingSpeed & 0xC0:X2} preserved)");
        Add(0x9A1, 1, "Previous facing/speed mirror", $"0x{bytes[0x9A1]:X2}");
        Add(0x9A2, 1, "Opaque display byte ($11A2)", $"0x{bytes[0x9A2]:X2}");
        Add(0x9A3, 1, "Save-screen area label id (display only)", SaveCatalog.AreaNameText(bytes[0x9A3]));
        Add(0x9A4, 0x9B5 - 0x9A4 + 1, "Opaque / mode-dependent display bytes", "Varying transition/display state; preserved.");
        Add(0x9B6, 0x9FB - 0x9B6 + 1, "Constant zero tail ($11B6-$11FB)", "Always 00 in all audited blocks; preserved.");

        var computed = SaveFormat.ChecksumSlot(bytes);
        var stored = U16(bytes, SaveLayout.ChecksumOffset);
        Add(
            SaveLayout.ChecksumOffset,
            2,
            "Checksum (16-bit LE word sum over 0x000..0x9FB)",
            $"stored 0x{stored:X4}, computed 0x{computed:X4} ({(stored == computed ? "OK" : "MISMATCH; fixed on save")})");
        Add(
            SaveLayout.MarkerOffset,
            2,
            "Slot marker",
            $"{bytes[SaveLayout.MarkerOffset]:X2} {bytes[SaveLayout.MarkerOffset + 1]:X2}" +
            (SaveFormat.SlotMarkerOk(bytes) ? " (valid CD CD marker)" : " (missing CD CD marker)"));
        return annotations;
    }

    private static void AddMemberAnnotations(List<RawAnnotation> annotations, byte[] bytes, int fieldBase, string prefix)
    {
        void Add(int offset, int length, string label, string detail = "")
        {
            annotations.Add(new RawAnnotation(fieldBase + offset, length, $"{prefix} {label}", detail));
        }

        var characterId = bytes[fieldBase + SaveLayout.CharacterIdOffset];
        var character = SaveCatalog.CharacterFor(characterId);
        var characterName = string.IsNullOrEmpty(character?.Name) ? "(blank table slot)" : character!.Name!;
        Add(SaveLayout.CharacterIdOffset, 1, "character ID", $"0x{characterId:X2} {characterName}");
        Add(SaveLayout.PackedSexHandOffset, 1, "sex/hand byte", $"0x{bytes[fieldBase + SaveLayout.PackedSexHandOffset]:X2}");
        Add(SaveLayout.PackedStatusOffset, 2, "status word", $"0x{U16(bytes, fieldBase + SaveLayout.PackedStatusOffset):X4}");
        Add(0x0C, 2, "HP", U16(bytes, fieldBase + 0x0C).ToString());
        Add(0x0E, 2, "max HP", U16(bytes, fieldBase + 0x0E).ToString());
        Add(SaveLayout.PackedReservedOffset, 2, "reserved word", $"0x{U16(bytes, fieldBase + SaveLayout.PackedReservedOffset):X4}");
        Add(SaveLayout.PackedStateGateOffset, 2, "state gate word", $"0x{U16(bytes, fieldBase + SaveLayout.PackedStateGateOffset):X4}");
        var stats = new string[SaveLayout.StatsCount];
        for (var index = 0; index < SaveLayout.StatsCount; index += 1)
        {
            stats[index] = $"{SaveCatalog.StatLabels[index]} {bytes[fieldBase + 0x14 + index]}";
        }
        Add(0x14, SaveLayout.StatsCount, "stats", string.Join(", ", stats));

        var magicColumns = new string[SaveLayout.MagicColumnCount];
        for (var column = 0; column < SaveLayout.MagicColumnCount; column += 1)
        {
            var first = bytes[fieldBase + SaveLayout.MagicOffset + column];
            var stored = (first & 0x80) != 0 ? 1 : 0;
            var element = SaveCatalog.ElementForColumn(column, stored);
            var max = bytes[fieldBase + SaveLayout.MagicOffset + SaveLayout.MagicColumnStride + column];
            var mask = bytes[fieldBase + SaveLayout.MagicOffset + SaveLayout.MagicColumnStride * 2 + column];
            magicColumns[column] = $"{element.Name} {first & 0x7F}/{max} mask 0x{mask:X2}";
        }
        Add(SaveLayout.MagicOffset, 15, "magic columns (current/max/mask)", string.Join("; ", magicColumns));
        Add(SaveLayout.PackedArmorLeadOffset, 1, "armor lead byte", $"0x{bytes[fieldBase + SaveLayout.PackedArmorLeadOffset]:X2}");
        var armor = new string[SaveLayout.ArmorCount];
        for (var index = 0; index < SaveLayout.ArmorCount; index += 1)
        {
            var id = bytes[fieldBase + 0x2C + index * 2];
            var aux = bytes[fieldBase + 0x2D + index * 2];
            armor[index] = $"{SaveCatalog.ArmorLabels[index]} {id} {SaveCatalog.RawItemName(id)} (aux 0x{aux:X2})";
        }
        Add(0x2C, 14, "armor pairs (id, auxiliary)", string.Join("; ", armor));
        var weapons = new string[SaveLayout.WeaponCount];
        for (var weapon = 0; weapon < SaveLayout.WeaponCount; weapon += 1)
        {
            var id = bytes[fieldBase + SaveLayout.WeaponOffset + weapon * 2];
            var uses = bytes[fieldBase + SaveLayout.WeaponOffset + 1 + weapon * 2];
            weapons[weapon] = $"[{weapon + 1}] {id} {SaveCatalog.RawItemName(id)} uses {uses}";
        }
        Add(SaveLayout.WeaponOffset, 16, "weapon pairs (id, uses)", string.Join("; ", weapons));
        Add(0x4A, 1, "max WP", bytes[fieldBase + 0x4A].ToString());
        Add(0x4B, 1, "WP", bytes[fieldBase + 0x4B].ToString());
    }

    private static ushort U16(byte[] bytes, int offset)
    {
        return (ushort)(bytes[offset] | (bytes[offset + 1] << 8));
    }
}
