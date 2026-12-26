using System;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Net.NetworkInformation;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: System.Reflection.AssemblyTitle("Willow's Whisper")]
[assembly: System.Reflection.AssemblyProduct("Willow's Whisper")]
[assembly: System.Reflection.AssemblyVersion("1.0.0.0")]
internal sealed class StationWindow : Form
{
    readonly WebView2 game = new WebView2();
    readonly string folder = AppDomain.CurrentDomain.BaseDirectory;
    const string Solo = "https://station.invalid/willows-whisper.html";
    Uri current = new Uri(Solo);
    Process host;
    bool fullscreen;
    FormWindowState previousState;
    FormBorderStyle previousBorder;
    Rectangle previousBounds;
    bool previousTopMost, inMatch;

    void SetFullscreen(bool enabled)
    {
        if (enabled == fullscreen) return;
        fullscreen = enabled;
        if (enabled) {
            var screen = Screen.FromControl(this);
            previousState = WindowState;
            previousBorder = FormBorderStyle;
            previousBounds = RestoreBounds;
            previousTopMost = TopMost;
            WindowState = FormWindowState.Normal;
            FormBorderStyle = FormBorderStyle.None;
            Bounds = screen.Bounds;
            TopMost = inMatch;
        } else {
            TopMost = previousTopMost;
            FormBorderStyle = previousBorder;
            Bounds = previousBounds;
            WindowState = previousState;
        }
    }
    internal StationWindow()
    {
        Text = "Willow's Whisper";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        StartPosition = FormStartPosition.CenterScreen;
        ClientSize = new Size(1280, 760);
        MinimumSize = new Size(800, 540);
        WindowState = FormWindowState.Maximized;
        BackColor = Color.FromArgb(17, 7, 29);
        game.DefaultBackgroundColor = BackColor;
        game.Dock = DockStyle.Fill;
        Controls.Add(game);
        Shown += async delegate {
            SetFullscreen(true);
            try {
                string profile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"GlukhayaSmena","Player");
                var environment = await CoreWebView2Environment.CreateAsync(null,profile);
                await game.EnsureCoreWebView2Async(environment);
                var core = game.CoreWebView2;
                core.SetVirtualHostNameToFolderMapping("station.invalid",Path.Combine(folder,"Data"),CoreWebView2HostResourceAccessKind.DenyCors);
                core.Settings.IsStatusBarEnabled=false;
                core.Settings.IsZoomControlEnabled=false;
                core.Settings.AreDefaultContextMenusEnabled=false;
                core.Settings.IsPasswordAutosaveEnabled=false;
                core.NavigationStarting += delegate(object sender, CoreWebView2NavigationStartingEventArgs e) {
                    Uri uri;
                    if(!Uri.TryCreate(e.Uri,UriKind.Absolute,out uri) || uri.GetLeftPart(UriPartial.Authority)!=current.GetLeftPart(UriPartial.Authority))e.Cancel=true;
                };
                core.NewWindowRequested += delegate(object sender, CoreWebView2NewWindowRequestedEventArgs e){e.Handled=true;};
                var lastModel=Path.Combine(profile,"last-model.txt");
                core.WebMessageReceived += delegate(object sender, CoreWebView2WebMessageReceivedEventArgs e){
                    if(e.Source!=current.AbsoluteUri)return;
                    string message;
                    try { message=e.TryGetWebMessageAsString(); } catch(ArgumentException) { return; }
                    if(message.StartsWith("shift:last:")){
                        try {
                            if(message=="shift:last:query" && File.Exists(lastModel))
                                core.PostWebMessageAsString("shift:last:"+File.ReadAllText(lastModel));
                            else if(Regex.IsMatch(message,@"^shift:last:(?:-[1-4]|[0-3])$"))
                                File.WriteAllText(lastModel,message.Substring(11));
                        } catch(IOException) {} catch(UnauthorizedAccessException) {}
                    }
                    if(message=="shift:match" || message=="shift:menu"){
                        inMatch=message=="shift:match";
                        if(fullscreen) TopMost=inMatch;
                    }
                    if(message=="lan")BeginInvoke(new Action(NetworkMenu));
                    if(message=="shift:quit")BeginInvoke(new Action(Close));
                    if(message=="shift:fullscreen:toggle")SetFullscreen(!fullscreen);
                    if(message=="shift:fullscreen:toggle" || message=="shift:fullscreen:query")
                        core.PostWebMessageAsString(fullscreen?"shift:fullscreen:on":"shift:fullscreen:off");
                };
                core.Navigate(Solo);
            } catch(Exception error) {
                MessageBox.Show(this,"Для запуска требуется Microsoft Edge WebView2 Runtime (x64).\n"+error.Message,Text);
                Close();
            }
        };
        FormClosed += delegate{
            if(host!=null){try{if(!host.HasExited)host.Kill();}catch(InvalidOperationException){}host.Dispose();}
        };
    }
    void Open(Uri uri){inMatch=false;TopMost=false;current=uri;game.CoreWebView2.Navigate(uri.AbsoluteUri);}
    static bool LocalAddress(IPAddress ip)
    {
        if(ip.AddressFamily!=AddressFamily.InterNetwork)return false;
        byte[] b=ip.GetAddressBytes();
        return PermittedLanAddress(ip,b[0]==26 && RadminActive());
    }
    static bool PermittedLanAddress(IPAddress ip,bool radminActive)
    {
        if(ip.AddressFamily!=AddressFamily.InterNetwork)return false;
        byte[] b=ip.GetAddressBytes();
        return (b[0]==26&&radminActive) || b[0]==127 || b[0]==10 || (b[0]==100&&b[1]>=64&&b[1]<=127) || (b[0]==192&&b[1]==168) || (b[0]==172&&b[1]>=16&&b[1]<=31) || (b[0]==169&&b[1]==254);
    }
    static bool RadminActive()
    {
        try {
            return NetworkInterface.GetAllNetworkInterfaces().Any(adapter =>
                adapter.OperationalStatus==OperationalStatus.Up &&
                (adapter.Name.IndexOf("Radmin",StringComparison.OrdinalIgnoreCase)>=0 ||
                 adapter.Description.IndexOf("Radmin",StringComparison.OrdinalIgnoreCase)>=0) &&
                adapter.GetIPProperties().UnicastAddresses.Any(entry =>
                    entry.Address.AddressFamily==AddressFamily.InterNetwork && entry.Address.GetAddressBytes()[0]==26));
        } catch(NetworkInformationException) { return false; }
    }
    static IEnumerable<IPAddress> DiscoveryTargets()
    {
        var addresses = new HashSet<IPAddress>{IPAddress.Broadcast,IPAddress.Loopback};
        try {
            foreach (var adapter in NetworkInterface.GetAllNetworkInterfaces()) {
                if(adapter.OperationalStatus!=OperationalStatus.Up)continue;
                foreach (var local in adapter.GetIPProperties().UnicastAddresses) {
                    if(!LocalAddress(local.Address)||local.IPv4Mask==null)continue;
                    var address=local.Address.GetAddressBytes();var mask=local.IPv4Mask.GetAddressBytes();
                    var broadcast=new byte[4];
                    for(int i=0;i<4;i++)broadcast[i]=(byte)(address[i]|(~mask[i]&255));
                    addresses.Add(new IPAddress(broadcast));
                }
            }
        } catch(NetworkInformationException) {}
        return addresses;
    }
    static Uri InternetEndpoint(string text)
    {
        Uri uri;
        if(!Uri.TryCreate(text.Trim(),UriKind.Absolute,out uri)||uri.Scheme!="https"||
            uri.AbsolutePath!="/"||uri.UserInfo!=""||uri.Fragment!=""||String.IsNullOrWhiteSpace(uri.Host))return null;
        if(uri.Query=="")return new Uri(uri,"?host=1");
        return Regex.IsMatch(uri.Query,@"^\?room=[A-Fa-f0-9]{6}$")?
            new Uri(uri,"?room="+uri.Query.Substring(6).ToUpperInvariant()):null;
    }
    static Uri DirectInvite(string text)
    {
        var match=Regex.Match(text.Trim().ToUpperInvariant(),@"^([A-F0-9]{6})@([0-9.]+):([0-9]{1,5})$");
        IPAddress ip;int port;
        if(!match.Success||!IPAddress.TryParse(match.Groups[2].Value,out ip)||!LocalAddress(ip)||
           !int.TryParse(match.Groups[3].Value,out port)||port<1||port>65535)return null;
        return new Uri("http://"+ip+":"+port+"/?room="+match.Groups[1].Value);
    }
    static async Task<Uri> FindLobby(string code)
    {
        using(var client=new UdpClient(new IPEndPoint(IPAddress.Any,0))){
            client.EnableBroadcast=true;
            var query=Encoding.ASCII.GetBytes("SHIFT-FIND: "+code);
            var targets=DiscoveryTargets();
            var receive=client.ReceiveAsync();
            for(int attempt=0;attempt<3;attempt++){
                foreach(var target in targets){
                    try{await client.SendAsync(query,query.Length,new IPEndPoint(target,4310));}
                    catch(SocketException){}
                }
                var timeout=Task.Delay(650);
                while(await Task.WhenAny(receive,timeout)==receive){
                    var packet=await receive;
                    receive=client.ReceiveAsync();
                    if(packet.RemoteEndPoint.Port!=4310||!LocalAddress(packet.RemoteEndPoint.Address))continue;
                    if(Encoding.ASCII.GetString(packet.Buffer)!="SHIFT-ROOM: "+code)continue;
                    var server=new Uri("http://"+packet.RemoteEndPoint.Address+":4310/");
                    if(await Ready(server))return new Uri(server,"?room="+code);
                }
            }
            return null;
        }
    }
    void NetworkMenu()
    {
        using(var pane=new Form()){
            pane.Text="Willow’s Whisper   /   Лобби";pane.Icon=Icon;
            pane.BackColor=Color.FromArgb(28,12,43);pane.ForeColor=Color.White;
            pane.Font=new Font("Segoe UI",9F,FontStyle.Regular);pane.ClientSize=new Size(504,202);
            pane.StartPosition=FormStartPosition.CenterParent;pane.FormBorderStyle=FormBorderStyle.FixedDialog;
            pane.MaximizeBox=false;pane.MinimizeBox=false;
            var hint=new Label{Text="Код комнаты, приглашение или HTTPS-адрес",Left=16,Top=15,AutoSize=true};
            var input=new TextBox{Text="",Left=16,Top=39,Width=470};
            var join=new Button{Text="Подключиться",Left=16,Top=78,Width=143,Height=32};
            var start=new Button{Text="Стать ведущим",Left=169,Top=78,Width=143,Height=32};
            var solo=new Button{Text="Одиночная игра",Left=322,Top=78,Width=164,Height=32};
            var info=new Label{Text="Для игры через интернет вставьте адрес сервера HTTPS или приглашение с этим адресом.",Left=16,Width=470,Height=68,Top=127};
            input.BackColor=Color.FromArgb(54,27,83);input.ForeColor=Color.White;
            info.ForeColor=Color.FromArgb(236,199,255);
            foreach(Button b in new[]{join,start,solo}){
                b.FlatStyle=FlatStyle.Flat;b.FlatAppearance.BorderSize=0;
                b.BackColor=b==join?Color.FromArgb(211,12,107):Color.FromArgb(93,39,159);
                b.ForeColor=Color.White;b.Cursor=Cursors.Hand;
            }
            pane.Controls.AddRange(new Control[]{hint,input,join,start,solo,info});
            solo.Click+=delegate{Open(new Uri(Solo));pane.Close();};
            join.Click+=async delegate{
                string value=input.Text.Trim().ToUpperInvariant();
                var internet=InternetEndpoint(input.Text);
                if(internet!=null){
                    join.Enabled=false;info.Text="Проверяем интернет-сервер…";
                    if(await Ready(internet)){Open(internet);pane.Close();return;}
                    info.Text="Интернет-сервер не ответил. Проверьте адрес HTTPS.";
                    join.Enabled=true;return;
                }
                var direct=DirectInvite(value);
                if(direct!=null){
                    join.Enabled=false;info.Text="Проверяем адрес из приглашения…";
                    if(await Ready(direct)){Open(direct);pane.Close();return;}
                    info.Text="По адресу из приглашения сервер не ответил.";join.Enabled=true;return;
                }
                if(Regex.IsMatch(value,@"^[A-F0-9]{6}$")){
                    join.Enabled=false;info.Text="Ищем комнату…";
                    try{
                        var found=await FindLobby(value);
                        if(found!=null){Open(found);pane.Close();return;}
                    }catch(SocketException){}
                    info.Text="Комната по коду не найдена. Попросите хоста прислать прямое приглашение. Для Radmin используйте IP хоста из Radmin VPN.";
                    join.Enabled=true;return;
                }
                Uri uri;IPAddress addr;
                if(!Uri.TryCreate("http://"+input.Text.Trim(),UriKind.Absolute,out uri)||!IPAddress.TryParse(uri.Host,out addr)||!LocalAddress(addr)||uri.AbsolutePath!="/"||uri.Query!=""||uri.Fragment!=""||uri.UserInfo!=""){
                    info.Text="Введите приглашение, HTTPS-адрес или локальный IPv4 и порт, например 192.168.1.10:4310.";return;
                }
                join.Enabled=false;
                if(await Ready(uri)){Open(uri);pane.Close();}
                else {info.Text="Сервер игры не ответил. Проверьте адрес и порт ведущего.";join.Enabled=true;}
            };
            start.Click+=async delegate{
                start.Enabled=false;
                var uri=new Uri("http://127.0.0.1:4310/");
                try{
                    if(!await Ready(uri)){
                        string node=Path.Combine(folder,"Server","node.exe");
                        if(!File.Exists(node))node="node.exe";
                        host=Process.Start(new ProcessStartInfo(node,"server.cjs"){
                            WorkingDirectory=Path.Combine(folder,"Server"),UseShellExecute=false,CreateNoWindow=true
                        });
                        bool ok=false;
                        for(int i=0;i<24&&!ok;i++){await Task.Delay(150);ok=await Ready(uri);if(host.HasExited&&!ok)break;}
                        if(!ok)throw new IOException("Сервер не открыл порт 4310.");
                    }
                    Open(new Uri(uri,"?host=1"));pane.Close();
                }catch(Exception err){info.Text="Не удалось запустить игровой сервер. "+err.Message;start.Enabled=true;}
            };
            pane.ShowDialog(this);
        }
    }
    static async Task<bool> Ready(Uri uri)
    {
        try{
            var request=(HttpWebRequest)WebRequest.Create(new Uri(uri,"api/status"));
            request.Proxy=null;request.AllowAutoRedirect=false;
            var pending=request.GetResponseAsync();
            if(await Task.WhenAny(pending,Task.Delay(900))!=pending){request.Abort();return false;}
            using(var response=await pending)using(var reader=new StreamReader(response.GetResponseStream()))
                return (await reader.ReadToEndAsync()).Contains("\"willows-whisper\"");
        }catch(WebException){return false;}
    }
    [STAThread]
    static void Main(){
        Application.EnableVisualStyles();Application.SetCompatibleTextRenderingDefault(false);
        Application.Run(new StationWindow());
    }
}
