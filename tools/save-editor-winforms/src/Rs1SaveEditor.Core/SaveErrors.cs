namespace Rs1SaveEditor.Core;

public enum SaveErrorCode
{
    Validation,
    NotFound,
    Conflict,
    IoError,
    InvalidOperation
}

public sealed class SaveEditorException : Exception
{
    public SaveErrorCode Code { get; }

    public SaveEditorException(SaveErrorCode code, string message, Exception? innerException = null)
        : base(message, innerException)
    {
        Code = code;
    }
}
