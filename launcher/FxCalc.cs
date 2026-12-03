// fx-570ES 계산기 실행기: 같은 폴더의 index.html 을 주소창 없는 단독 창(Edge 앱 모드)으로 연다.
// 빌드: launcher\build.ps1  (Windows 기본 .NET Framework csc 사용, 추가 설치 불필요)
using System;
using System.Diagnostics;
using System.IO;
using System.Windows.Forms;

[assembly: System.Reflection.AssemblyTitle("fx-570ES 스타일 공학용 계산기")]
[assembly: System.Reflection.AssemblyProduct("fx-570ES 스타일 공학용 계산기")]
[assembly: System.Reflection.AssemblyVersion("1.0.0.0")]

internal static class FxCalc
{
    // 계산기 본체(420×835 CSS px) + 창 제목줄·테두리 여유
    private const int WindowWidth = 460;
    private const int WindowHeight = 890;
    private const string ProfileFolder = "FX570ES-Calculator";

    [STAThread]
    private static int Main()
    {
        string appDir = AppDomain.CurrentDomain.BaseDirectory;
        string page = Path.Combine(appDir, "index.html");
        if (!File.Exists(page))
        {
            return Fail("index.html 을 찾을 수 없습니다.\n실행 파일을 계산기 폴더 안에 두세요.\n\n찾은 위치: " + page);
        }

        string browser = FindBrowser();
        if (browser == null)
        {
            return Fail("Microsoft Edge 또는 Chrome 을 찾을 수 없습니다.");
        }

        // 설정·메모리(localStorage)가 이 프로필 폴더에 계속 저장된다
        string profile = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), ProfileFolder);
        string url = new Uri(page).AbsoluteUri + "?app";

        string args = string.Join(" ", new[]
        {
            Quote("--app=" + url),
            "--window-size=" + WindowWidth + "," + WindowHeight,
            Quote("--user-data-dir=" + profile),
            "--no-first-run",
            "--no-default-browser-check",
            "--disable-sync",
        });

        try
        {
            Process.Start(new ProcessStartInfo(browser, args) { UseShellExecute = false });
            return 0;
        }
        catch (Exception e)
        {
            return Fail("계산기 창을 열지 못했습니다.\n\n" + e.Message);
        }
    }

    private static string FindBrowser()
    {
        string[] roots =
        {
            Environment.GetEnvironmentVariable("ProgramFiles(x86)"),
            Environment.GetEnvironmentVariable("ProgramFiles"),
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        };
        string[] rel =
        {
            @"Microsoft\Edge\Application\msedge.exe",
            @"Google\Chrome\Application\chrome.exe",
        };
        foreach (string r in rel)
        {
            foreach (string root in roots)
            {
                if (string.IsNullOrEmpty(root)) continue;
                string p = Path.Combine(root, r);
                if (File.Exists(p)) return p;
            }
        }
        return null;
    }

    private static string Quote(string s)
    {
        return "\"" + s.Replace("\"", "\\\"") + "\"";
    }

    private static int Fail(string message)
    {
        MessageBox.Show(message, "fx-570ES 계산기", MessageBoxButtons.OK, MessageBoxIcon.Error);
        return 1;
    }
}
