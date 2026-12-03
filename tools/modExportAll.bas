Option Compare Database
Option Explicit

' ============================================================================
'  modExportAll - exports everything in this Access database to text files
'
'  What it exports (into a new folder next to this database file):
'    tables\         one file per table: fields, types, sizes, defaults,
'                    validation, lookups, descriptions, indexes, primary keys
'    data\           one CSV per table (UTF-8, header row, all rows)
'    relationships.txt   all relationships, with fields, integrity and cascades
'    linked_tables.txt   linked tables and their sources (passwords masked)
'    backend_*\      if tables are linked to another Access file (split
'                    database), that file's table definitions and relationships
'    queries\        each query as .sql (readable) and .txt (full Access export)
'    forms\          each form (layout, properties, VBA code behind it)
'    reports\        each report (layout, properties, VBA code behind it)
'    macros\         each macro
'    modules\        each standard and class VBA module
'    references.txt  VBA library references
'    summary.txt     counts, row counts, anything skipped
'    errors.txt      only created if something could not be exported
'
'  Two ways to run it:
'    ExportEverything     everything above, including the table data.
'    ExportStructureOnly  everything above EXCEPT the table data: no data\
'                         folder. summary.txt still gives the number of rows
'                         in each table, and for each column how many rows
'                         have a value in it (counts only, never the values).
'                         The folder name ends in _structure_<date>.
'
'  How to run:
'    1. Work on a COPY of your database.
'    2. Open it in Access, press Alt+F11 to open the VBA editor.
'    3. Insert > Module, paste this whole file in.
'       (Or File > Import File... and choose this .bas file.)
'    4. Rename the module to modExportAll (Properties window, F4) so it
'       skips exporting itself. Optional.
'    5. Click inside ExportEverything (or ExportStructureOnly) below and
'       press F5.
'    6. A message box shows the export folder when it finishes.
'
'  What a structure-only export can still contain (read it before sharing):
'    - Words typed into the design itself: field descriptions, captions,
'      default values, value lists in drop-downs (for example a list of
'      salespeople), labels on forms and reports, and literal values in
'      query criteria or VBA code (for example a name in a WHERE clause).
'    - Linked-table paths (passwords are masked).
'    It contains no rows from any table.
'
'  Notes:
'    - Attachment, OLE Object and binary columns are not written to the CSVs
'      (they are listed in summary.txt). Their definitions are still exported.
'    - Dates are written as yyyy-mm-dd hh:nn:ss, Yes/No as 1/0, numbers with
'      a "." decimal point, empty values (Null) as empty fields.
' ============================================================================

Private Const MODULE_NAME As String = "modExportAll"

Private mRoot As String
Private mErrors As String
Private mErrCount As Long
Private mTableSummary As String
Private mSkipped As String
Private mLinked As String
Private mBackends As Collection
Private mTables As Long
Private mQueries As Long
Private mRelations As Long
Private mStructureOnly As Boolean
Private mFieldFill As String

' Everything, including the table data (data\*.csv).
Public Sub ExportEverything()
    RunExport False
End Sub

' Everything except the table data: designs, queries, forms, reports, code,
' row counts and per-column fill counts. No rows are written.
Public Sub ExportStructureOnly()
    RunExport True
End Sub

Private Sub RunExport(structureOnly As Boolean)
    Dim db As Object
    Dim baseName As String
    Dim nForms As Long, nReports As Long, nMacros As Long, nModules As Long
    Dim s As String
    Dim started As Date

    started = Now
    Set db = CurrentDb
    Set mBackends = New Collection
    mStructureOnly = structureOnly
    mErrors = "": mErrCount = 0: mTableSummary = "": mSkipped = "": mLinked = "": mFieldFill = ""
    mTables = 0: mQueries = 0: mRelations = 0

    baseName = CurrentProject.Name
    If InStrRev(baseName, ".") > 0 Then baseName = Left$(baseName, InStrRev(baseName, ".") - 1)
    mRoot = CurrentProject.Path & "\" & SafeName(baseName) & _
        IIf(mStructureOnly, "_structure_", "_export_") & Format$(Now, "yyyymmdd_hhnnss")

    MakeDir mRoot
    MakeDir mRoot & "\tables"
    If Not mStructureOnly Then MakeDir mRoot & "\data"
    MakeDir mRoot & "\queries"
    MakeDir mRoot & "\forms"
    MakeDir mRoot & "\reports"
    MakeDir mRoot & "\macros"
    MakeDir mRoot & "\modules"

    ExportTables db
    WriteUtf8 mRoot & "\relationships.txt", DescribeRelationships(db, True)
    If Len(mLinked) > 0 Then WriteUtf8 mRoot & "\linked_tables.txt", "LINKED TABLES" & vbCrLf & vbCrLf & mLinked
    ExportBackends
    ExportQueries db

    nForms = ExportObjects(acForm, CurrentProject.AllForms, "forms")
    nReports = ExportObjects(acReport, CurrentProject.AllReports, "reports")
    nMacros = ExportObjects(acMacro, CurrentProject.AllMacros, "macros")
    nModules = ExportObjects(acModule, CurrentProject.AllModules, "modules")

    ExportReferences

    ' ---- summary ----
    s = "EXPORT SUMMARY" & vbCrLf
    If mStructureOnly Then
        s = s & "Mode: structure only (no table data; counts only)" & vbCrLf
    Else
        s = s & "Mode: everything (including table data)" & vbCrLf
    End If
    s = s & "Database: " & CurrentProject.Name & vbCrLf
    s = s & "Access version: " & Application.Version & vbCrLf
    s = s & "Exported: " & Format$(started, "yyyy\-mm\-dd hh\:nn\:ss") & vbCrLf
    s = s & "Startup form: " & GetProp(db, "StartUpForm") & vbCrLf
    s = s & "Application title: " & GetProp(db, "AppTitle") & vbCrLf & vbCrLf
    s = s & "Tables:        " & mTables & vbCrLf
    s = s & "Relationships: " & mRelations & vbCrLf
    s = s & "Queries:       " & mQueries & vbCrLf
    s = s & "Forms:         " & nForms & vbCrLf
    s = s & "Reports:       " & nReports & vbCrLf
    s = s & "Macros:        " & nMacros & vbCrLf
    s = s & "Modules:       " & nModules & vbCrLf
    s = s & "Errors:        " & mErrCount & vbCrLf & vbCrLf
    s = s & "ROW COUNTS" & vbCrLf & mTableSummary & vbCrLf
    If mStructureOnly Then
        s = s & "COLUMNS IN USE (rows with a value / all rows; counts only)" & vbCrLf & mFieldFill & vbCrLf
    End If
    If Len(mSkipped) > 0 Then
        s = s & "COLUMNS NOT WRITTEN TO CSV (attachment / OLE / binary)" & vbCrLf & mSkipped & vbCrLf
    End If
    WriteUtf8 mRoot & "\summary.txt", s
    If Len(mErrors) > 0 Then WriteUtf8 mRoot & "\errors.txt", mErrors

    SysCmd acSysCmdClearStatus
    MsgBox IIf(mStructureOnly, "Structure-only export finished (no table data).", "Export finished.") & _
        vbCrLf & vbCrLf & mRoot & _
        IIf(mErrCount > 0, vbCrLf & vbCrLf & mErrCount & " item(s) had problems - see errors.txt.", ""), _
        vbInformation, "Export complete"
End Sub

' ---------------------------------------------------------------- tables ----

Private Sub ExportTables(db As Object)
    Dim tdf As Object
    For Each tdf In db.TableDefs
        If IsUserTable(tdf) Then
            Status "Table: " & tdf.Name
            ExportTableSchema tdf, mRoot & "\tables"
            NoteLinked tdf
            If mStructureOnly Then
                CountTable db, tdf
            Else
                ExportTableData db, tdf
            End If
            mTables = mTables + 1
        End If
    Next
End Sub

Private Function IsUserTable(tdf As Object) As Boolean
    If Left$(tdf.Name, 4) = "MSys" Then Exit Function
    If Left$(tdf.Name, 1) = "~" Then Exit Function
    If (tdf.Attributes And &H80000002) = &H80000002 Then Exit Function  ' system object
    IsUserTable = True
End Function

Private Sub NoteLinked(tdf As Object)
    On Error GoTo Fail
    Dim c As String, path As String
    c = tdf.Connect
    If Len(c) = 0 Then Exit Sub
    mLinked = mLinked & tdf.Name & vbCrLf & _
        "  Source table: " & tdf.SourceTableName & vbCrLf & _
        "  Connect: " & MaskConnect(c) & vbCrLf & vbCrLf
    If Left$(c, 1) = ";" Then                       ' linked to another Access file
        path = GetConnValue(c, "DATABASE=")
        If Len(path) > 0 Then
            On Error Resume Next
            mBackends.Add c, LCase$(path)           ' keyed by path, so no duplicates
        End If
    End If
    Exit Sub
Fail:
    LogError "Linked table " & tdf.Name, Err.Description
End Sub

Private Sub ExportTableSchema(tdf As Object, folder As String)
    On Error GoTo Fail
    Dim s As String, v As String, a As String
    Dim fld As Object, idx As Object, f As Object, p As Variant

    s = "TABLE: " & tdf.Name & vbCrLf
    v = GetProp(tdf, "Description"): If Len(v) > 0 Then s = s & "Description: " & v & vbCrLf
    If Len(tdf.Connect) > 0 Then
        s = s & "Linked table. Source table: " & tdf.SourceTableName & vbCrLf
        s = s & "Connect: " & MaskConnect(tdf.Connect) & vbCrLf
    End If
    v = GetProp(tdf, "ValidationRule")
    If Len(v) > 0 Then s = s & "Table validation rule: " & v & "   Text: " & GetProp(tdf, "ValidationText") & vbCrLf

    s = s & vbCrLf & "FIELDS (in table order):" & vbCrLf
    For Each fld In tdf.Fields
        s = s & "- " & fld.Name & " | " & FieldTypeName(fld.Type)
        If fld.Type = 10 Or fld.Type = 18 Then s = s & "(" & fld.Size & ")"
        If (fld.Attributes And 16) <> 0 Then s = s & " | AutoNumber"
        If (fld.Attributes And 32768) <> 0 Then s = s & " | Hyperlink"
        If fld.Required Then s = s & " | Required"
        If fld.Type = 10 Or fld.Type = 12 Then s = s & " | AllowZeroLength=" & GetProp(fld, "AllowZeroLength")
        For Each p In Array("DefaultValue", "ValidationRule", "ValidationText", "Description", "Caption", _
                            "Format", "InputMask", "DecimalPlaces", "Expression", "TextFormat", _
                            "RowSourceType", "RowSource", "BoundColumn", "ColumnCount", "ColumnWidths", _
                            "LimitToList", "AllowMultipleValues")
            v = GetProp(fld, CStr(p))
            If Len(v) > 0 And Not (p = "DecimalPlaces" And v = "255") Then s = s & " | " & p & "=" & v
        Next
        s = s & vbCrLf
    Next

    s = s & vbCrLf & "INDEXES:" & vbCrLf
    For Each idx In tdf.Indexes
        a = ""
        For Each f In idx.Fields
            If Len(a) > 0 Then a = a & ", "
            a = a & f.Name
            If (f.Attributes And 1) <> 0 Then a = a & " DESC"
        Next
        s = s & "- " & idx.Name & " (" & a & ")"
        If idx.Primary Then s = s & " | PRIMARY KEY"
        If idx.Unique Then s = s & " | Unique"
        If idx.IgnoreNulls Then s = s & " | IgnoreNulls"
        If idx.Foreign Then s = s & " | Created by relationship"
        s = s & vbCrLf
    Next

    WriteUtf8 folder & "\" & SafeName(tdf.Name) & ".txt", s
    Exit Sub
Fail:
    LogError "Table structure " & tdf.Name, Err.Description
End Sub

Private Sub ExportTableData(db As Object, tdf As Object)
    On Error GoTo Fail
    Dim rs As Object, st As Object
    Dim cols() As Long, n As Long, i As Long, rows As Long
    Dim rowText As String, skipped As String

    Set rs = db.OpenRecordset("SELECT * FROM [" & tdf.Name & "]", 8)   ' forward-only, read-only
    ReDim cols(0 To rs.Fields.Count)
    For i = 0 To rs.Fields.Count - 1
        Select Case rs.Fields(i).Type
            Case 9, 11, 17, 101 To 109       ' binary, OLE, varbinary, attachment, multi-value
                If Len(skipped) > 0 Then skipped = skipped & ", "
                skipped = skipped & rs.Fields(i).Name & " (" & FieldTypeName(rs.Fields(i).Type) & ")"
            Case Else
                cols(n) = i
                n = n + 1
        End Select
    Next

    Set st = CreateObject("ADODB.Stream")
    st.Type = 2
    st.Charset = "utf-8"
    st.Open

    rowText = ""
    For i = 0 To n - 1
        If i > 0 Then rowText = rowText & ","
        rowText = rowText & CsvQuote(rs.Fields(cols(i)).Name)
    Next
    st.WriteText rowText & vbCrLf

    Do While Not rs.EOF
        rowText = ""
        For i = 0 To n - 1
            If i > 0 Then rowText = rowText & ","
            rowText = rowText & CsvValue(rs.Fields(cols(i)))
        Next
        st.WriteText rowText & vbCrLf
        rows = rows + 1
        If rows Mod 2000 = 0 Then Status "Table data: " & tdf.Name & " - " & rows & " rows"
        rs.MoveNext
    Loop
    rs.Close

    st.SaveToFile mRoot & "\data\" & SafeName(tdf.Name) & ".csv", 2
    st.Close

    mTableSummary = mTableSummary & tdf.Name & ": " & rows & vbCrLf
    If Len(skipped) > 0 Then mSkipped = mSkipped & tdf.Name & ": " & skipped & vbCrLf
    Exit Sub
Fail:
    LogError "Table data " & tdf.Name, Err.Description
    mTableSummary = mTableSummary & tdf.Name & ": FAILED (see errors.txt)" & vbCrLf
End Sub

' Structure-only: the number of rows, and for each column how many rows have a
' value in it. Counts only; no value is read into the export.
Private Sub CountTable(db As Object, tdf As Object)
    On Error GoTo Fail
    Dim rs As Object, fld As Object, total As Long, filled As Long, txt As String

    Status "Counting: " & tdf.Name
    Set rs = db.OpenRecordset("SELECT COUNT(*) FROM [" & tdf.Name & "]", 8)
    total = Nz(rs.Fields(0).Value, 0)
    rs.Close
    mTableSummary = mTableSummary & tdf.Name & ": " & total & vbCrLf

    txt = tdf.Name & ":" & vbCrLf
    For Each fld In tdf.Fields
        Select Case fld.Type
            Case 101 To 109                     ' attachment / multi-value: cannot be counted this way
                txt = txt & "  " & fld.Name & ": not counted (" & FieldTypeName(fld.Type) & ")" & vbCrLf
            Case Else
                filled = CountFilled(db, tdf.Name, fld)
                If filled < 0 Then
                    txt = txt & "  " & fld.Name & ": count failed" & vbCrLf
                Else
                    txt = txt & "  " & fld.Name & ": " & filled & " / " & total & vbCrLf
                End If
        End Select
    Next
    mFieldFill = mFieldFill & txt
    Exit Sub
Fail:
    LogError "Row count " & tdf.Name, Err.Description
    mTableSummary = mTableSummary & tdf.Name & ": FAILED (see errors.txt)" & vbCrLf
End Sub

' Rows where the column has a value: not Null, and for text not an empty string.
Private Function CountFilled(db As Object, tableName As String, fld As Object) As Long
    On Error GoTo Fail
    Dim rs As Object, cond As String
    cond = "[" & fld.Name & "] Is Not Null"
    If fld.Type = 10 Or fld.Type = 12 Then cond = cond & " AND [" & fld.Name & "] <> """""
    Set rs = db.OpenRecordset("SELECT COUNT(*) FROM [" & tableName & "] WHERE " & cond, 8)
    CountFilled = Nz(rs.Fields(0).Value, 0)
    rs.Close
    Exit Function
Fail:
    LogError "Column count " & tableName & "." & fld.Name, Err.Description
    CountFilled = -1
End Function

Private Function CsvValue(fld As Object) As String
    Dim v As Variant
    v = fld.Value
    If IsNull(v) Then Exit Function
    Select Case fld.Type
        Case 1                                           ' Yes/No
            CsvValue = IIf(v, "1", "0")
        Case 8                                           ' Date/Time
            CsvValue = Format$(v, "yyyy\-mm\-dd hh\:nn\:ss")
        Case 2, 3, 4, 5, 6, 7, 16, 19, 20, 21            ' numbers
            CsvValue = Trim$(Str$(v))
        Case 15                                          ' GUID
            If IsArray(v) Then CsvValue = CsvQuote(StringFromGUID(v)) Else CsvValue = CsvQuote(CStr(v))
        Case Else                                        ' text and everything else
            CsvValue = CsvQuote(CStr(v))
    End Select
End Function

Private Function CsvQuote(ByVal s As String) As String
    CsvQuote = """" & Replace(s, """", """""") & """"
End Function

' --------------------------------------------------------- relationships ----

Private Function DescribeRelationships(db As Object, countThem As Boolean) As String
    On Error GoTo Fail
    Dim rel As Object, f As Object, s As String, a As Long, jt As String

    s = "RELATIONSHIPS" & vbCrLf & _
        "Primary table = the 'one' side. Foreign table = the 'many' side." & vbCrLf & vbCrLf
    For Each rel In db.Relations
        If Left$(rel.Name, 4) <> "MSys" Then
            a = rel.Attributes
            s = s & "Relationship: " & rel.Name & vbCrLf
            s = s & "  Primary table: " & rel.Table & vbCrLf
            s = s & "  Foreign table: " & rel.ForeignTable & vbCrLf
            For Each f In rel.Fields
                s = s & "  Field: " & rel.Table & "." & f.Name & " -> " & rel.ForeignTable & "." & f.ForeignName & vbCrLf
            Next
            If (a And 16777216) <> 0 Then
                jt = "Left join"
            ElseIf (a And 33554432) <> 0 Then
                jt = "Right join"
            Else
                jt = "Inner join"
            End If
            s = s & "  Enforce referential integrity: " & YesNo((a And 2) = 0) & vbCrLf
            s = s & "  Cascade update: " & YesNo((a And 256) <> 0) & vbCrLf
            s = s & "  Cascade delete: " & YesNo((a And 4096) <> 0) & vbCrLf
            s = s & "  One-to-one: " & YesNo((a And 1) <> 0) & vbCrLf
            s = s & "  Join type: " & jt & vbCrLf
            If (a And 4) <> 0 Then s = s & "  (Inherited from a linked database)" & vbCrLf
            s = s & vbCrLf
            If countThem Then mRelations = mRelations + 1
        End If
    Next
    DescribeRelationships = s
    Exit Function
Fail:
    LogError "Relationships", Err.Description
    DescribeRelationships = s
End Function

' --------------------------------------------------- back-end databases ----

Private Sub ExportBackends()
    Dim c As Variant
    For Each c In mBackends
        ExportOneBackend CStr(c)
    Next
End Sub

Private Sub ExportOneBackend(connectStr As String)
    On Error GoTo Fail
    Dim bdb As Object, tdf As Object
    Dim path As String, pwd As String, folder As String, nm As String

    path = GetConnValue(connectStr, "DATABASE=")
    pwd = GetConnValue(connectStr, "PWD=")
    Status "Back-end: " & path
    If Len(pwd) > 0 Then
        Set bdb = DBEngine.OpenDatabase(path, False, True, ";PWD=" & pwd)
    Else
        Set bdb = DBEngine.OpenDatabase(path, False, True)
    End If

    nm = Mid$(path, InStrRev(path, "\") + 1)
    If InStrRev(nm, ".") > 0 Then nm = Left$(nm, InStrRev(nm, ".") - 1)
    folder = mRoot & "\backend_" & SafeName(nm)
    MakeDir folder
    MakeDir folder & "\tables"

    WriteUtf8 folder & "\source.txt", "Back-end database: " & path & vbCrLf & _
        IIf(mStructureOnly, _
            "Structure only: no table data. Row and column counts are in the main summary.txt (counted through the links).", _
            "Table data is in the main data\ folder (exported through the links).") & vbCrLf
    For Each tdf In bdb.TableDefs
        If IsUserTable(tdf) Then ExportTableSchema tdf, folder & "\tables"
    Next
    WriteUtf8 folder & "\relationships.txt", DescribeRelationships(bdb, True)
    bdb.Close
    Exit Sub
Fail:
    LogError "Back-end database " & path, Err.Description
End Sub

' --------------------------------------------------------------- queries ----

Private Sub ExportQueries(db As Object)
    Dim qdf As Object
    For Each qdf In db.QueryDefs
        If Left$(qdf.Name, 1) <> "~" Then          ' "~" = hidden SQL behind forms/reports
            Status "Query: " & qdf.Name
            ExportOneQuery qdf
        End If
    Next
End Sub

Private Sub ExportOneQuery(qdf As Object)
    On Error GoTo Fail
    Dim s As String, base As String, v As String

    base = mRoot & "\queries\" & SafeName(qdf.Name)
    s = "-- Query: " & qdf.Name & vbCrLf
    s = s & "-- Type: " & QueryTypeName(qdf.Type) & vbCrLf
    v = GetProp(qdf, "Description"): If Len(v) > 0 Then s = s & "-- Description: " & v & vbCrLf
    If Len(qdf.Connect) > 0 Then s = s & "-- Connect: " & MaskConnect(qdf.Connect) & vbCrLf
    s = s & QueryParams(qdf)
    s = s & vbCrLf & qdf.SQL
    WriteUtf8 base & ".sql", s

    Application.SaveAsText acQuery, qdf.Name, base & ".txt"
    mQueries = mQueries + 1
    Exit Sub
Fail:
    LogError "Query " & qdf.Name, Err.Description
End Sub

Private Function QueryParams(qdf As Object) As String
    On Error Resume Next
    Dim p As Object, s As String
    For Each p In qdf.Parameters
        s = s & "-- Parameter: " & p.Name & " (" & FieldTypeName(p.Type) & ")" & vbCrLf
    Next
    QueryParams = s
End Function

' ---------------------------------------- forms, reports, macros, modules ----

Private Function ExportObjects(objType As Long, coll As Object, folder As String) As Long
    Dim obj As Object, n As Long
    For Each obj In coll
        If Not (objType = acModule And obj.Name = MODULE_NAME) Then
            Status folder & ": " & obj.Name
            If SaveOne(objType, obj.Name, mRoot & "\" & folder & "\" & SafeName(obj.Name) & ".txt", folder) Then n = n + 1
        End If
    Next
    ExportObjects = n
End Function

Private Function SaveOne(objType As Long, nm As String, path As String, what As String) As Boolean
    On Error GoTo Fail
    Application.SaveAsText objType, nm, path
    SaveOne = True
    Exit Function
Fail:
    LogError what & " " & nm, Err.Description
End Function

Private Sub ExportReferences()
    On Error Resume Next
    Dim r As Object, s As String
    s = "VBA REFERENCES" & vbCrLf & vbCrLf
    For Each r In Application.References
        s = s & r.Name & " | " & r.FullPath
        If r.IsBroken Then s = s & " | BROKEN"
        s = s & vbCrLf
    Next
    WriteUtf8 mRoot & "\references.txt", s
End Sub

' --------------------------------------------------------------- helpers ----

Private Sub WriteUtf8(path As String, text As String)
    Dim st As Object
    Set st = CreateObject("ADODB.Stream")
    st.Type = 2
    st.Charset = "utf-8"
    st.Open
    st.WriteText text
    st.SaveToFile path, 2
    st.Close
End Sub

Private Sub MakeDir(path As String)
    If Len(Dir$(path, vbDirectory)) = 0 Then MkDir path
End Sub

Private Function SafeName(ByVal s As String) As String
    Dim c As Variant
    For Each c In Array("\", "/", ":", "*", "?", """", "<", ">", "|")
        s = Replace(s, c, "_")
    Next
    SafeName = Trim$(s)
End Function

Private Function GetProp(obj As Object, propName As String) As String
    On Error Resume Next
    GetProp = CStr(obj.Properties(propName).Value)
End Function

Private Function GetConnValue(ByVal c As String, key As String) As String
    Dim p As Long, e As Long
    p = InStr(1, c, key, vbTextCompare)
    If p = 0 Then Exit Function
    e = InStr(p, c, ";")
    If e = 0 Then e = Len(c) + 1
    GetConnValue = Mid$(c, p + Len(key), e - p - Len(key))
End Function

Private Function MaskConnect(ByVal s As String) As String
    Dim k As Variant, p As Long, e As Long
    For Each k In Array("PWD=", "PASSWORD=")
        p = InStr(1, s, k, vbTextCompare)
        Do While p > 0
            e = InStr(p, s, ";")
            If e = 0 Then e = Len(s) + 1
            s = Left$(s, p + Len(k) - 1) & "***" & Mid$(s, e)
            p = InStr(p + Len(k) + 3, s, k, vbTextCompare)
        Loop
    Next
    MaskConnect = s
End Function

Private Function FieldTypeName(t As Long) As String
    Select Case t
        Case 1: FieldTypeName = "Yes/No"
        Case 2: FieldTypeName = "Byte"
        Case 3: FieldTypeName = "Integer"
        Case 4: FieldTypeName = "Long Integer"
        Case 5: FieldTypeName = "Currency"
        Case 6: FieldTypeName = "Single"
        Case 7: FieldTypeName = "Double"
        Case 8: FieldTypeName = "Date/Time"
        Case 9: FieldTypeName = "Binary"
        Case 10: FieldTypeName = "Short Text"
        Case 11: FieldTypeName = "OLE Object"
        Case 12: FieldTypeName = "Long Text"
        Case 15: FieldTypeName = "Replication ID (GUID)"
        Case 16: FieldTypeName = "Large Number"
        Case 17: FieldTypeName = "VarBinary"
        Case 18: FieldTypeName = "Char"
        Case 19: FieldTypeName = "Numeric"
        Case 20: FieldTypeName = "Decimal"
        Case 21: FieldTypeName = "Float"
        Case 22: FieldTypeName = "Time"
        Case 23: FieldTypeName = "Timestamp"
        Case 101: FieldTypeName = "Attachment"
        Case 102 To 109: FieldTypeName = "Multi-value"
        Case Else: FieldTypeName = "Type " & t
    End Select
End Function

Private Function QueryTypeName(t As Long) As String
    Select Case t
        Case 0: QueryTypeName = "Select"
        Case 16: QueryTypeName = "Crosstab"
        Case 32: QueryTypeName = "Delete"
        Case 48: QueryTypeName = "Update"
        Case 64: QueryTypeName = "Append"
        Case 80: QueryTypeName = "Make-table"
        Case 96: QueryTypeName = "Data-definition"
        Case 112: QueryTypeName = "Pass-through"
        Case 128: QueryTypeName = "Union"
        Case Else: QueryTypeName = "Type " & t
    End Select
End Function

Private Function YesNo(b As Boolean) As String
    YesNo = IIf(b, "Yes", "No")
End Function

Private Sub LogError(what As String, desc As String)
    mErrors = mErrors & what & ": " & desc & vbCrLf
    mErrCount = mErrCount + 1
End Sub

Private Sub Status(msg As String)
    SysCmd acSysCmdSetStatus, Left$(msg, 200)
    DoEvents
End Sub
