using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Text;

internal static class NativeHostLauncher
{
    private const uint MaximumMessageBytes = 1024 * 1024;
    private const string AllowedExtensionOrigin = "chrome-extension://fpeohihkbhijmaijkakocnojhcbfngph";

    private static string QuoteArgument(string value)
    {
        if (value.Contains("\"")) throw new ArgumentException("Unexpected quote in native host argument.");
        return "\"" + value + "\"";
    }

    private static int ReadExactly(Stream input, byte[] buffer, int count)
    {
        int offset = 0;
        while (offset < count)
        {
            int read = input.Read(buffer, offset, count - offset);
            if (read == 0) return offset;
            offset += read;
        }
        return offset;
    }

    private static void WriteError(string message)
    {
        byte[] body = Encoding.UTF8.GetBytes("{\"ok\":false,\"error\":\"" + message.Replace("\\", "\\\\").Replace("\"", "\\\"") + "\"}");
        byte[] header = BitConverter.GetBytes((uint)body.Length);
        Stream output = Console.OpenStandardOutput();
        output.Write(header, 0, header.Length);
        output.Write(body, 0, body.Length);
        output.Flush();
    }

    public static int Main(string[] args)
    {
        string origin = args.FirstOrDefault(value => value.StartsWith("chrome-extension://", StringComparison.OrdinalIgnoreCase));
        if (origin == null || !String.Equals(origin.TrimEnd('/'), AllowedExtensionOrigin, StringComparison.OrdinalIgnoreCase))
        {
            WriteError("Extension origin không được cho phép.");
            return 1;
        }

        string parentWindow = args.FirstOrDefault(value => value.StartsWith("--parent-window=", StringComparison.OrdinalIgnoreCase));
        string configPath = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "native-host-config.txt");
        if (!File.Exists(configPath))
        {
            WriteError("Thiếu cấu hình Native Messaging cục bộ.");
            return 1;
        }
        string[] config = File.ReadAllLines(configPath, Encoding.UTF8);
        if (config.Length < 2 || String.IsNullOrWhiteSpace(config[0]) || String.IsNullOrWhiteSpace(config[1]))
        {
            WriteError("Cấu hình Native Messaging cục bộ không đầy đủ.");
            return 1;
        }
        string nodePath = config[0].Trim();
        string hostScript = config[1].Trim();
        if (!File.Exists(nodePath) || !File.Exists(hostScript))
        {
            WriteError("Không tìm thấy Node runtime hoặc helper đã đăng ký.");
            return 1;
        }

        Stream browserInput = Console.OpenStandardInput();
        byte[] headerBytes = new byte[4];
        if (ReadExactly(browserInput, headerBytes, headerBytes.Length) != headerBytes.Length) return 1;
        uint bodyLength = BitConverter.ToUInt32(headerBytes, 0);
        if (bodyLength > MaximumMessageBytes)
        {
            WriteError("Yêu cầu vượt giới hạn Native Messaging.");
            return 1;
        }
        byte[] body = new byte[bodyLength];
        if (ReadExactly(browserInput, body, body.Length) != body.Length) return 1;

        ProcessStartInfo start = new ProcessStartInfo();
        start.FileName = nodePath;
        start.Arguments = QuoteArgument(hostScript) + " " + QuoteArgument(origin) +
            (String.IsNullOrEmpty(parentWindow) ? "" : " " + QuoteArgument(parentWindow));
        start.UseShellExecute = false;
        start.CreateNoWindow = true;
        start.RedirectStandardInput = true;
        start.RedirectStandardOutput = true;

        using (Process child = Process.Start(start))
        {
            Stream childInput = child.StandardInput.BaseStream;
            childInput.Write(headerBytes, 0, headerBytes.Length);
            childInput.Write(body, 0, body.Length);
            childInput.Flush();
            childInput.Close();
            child.StandardOutput.BaseStream.CopyTo(Console.OpenStandardOutput());
            child.WaitForExit();
            return child.ExitCode;
        }
    }
}