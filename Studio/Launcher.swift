import Cocoa
import WebKit
import Foundation
import AVFoundation

@main
final class Studio: NSObject, NSApplicationDelegate, WKUIDelegate, WKNavigationDelegate, WKDownloadDelegate, NSWindowDelegate {
    static func main(){
        let app=NSApplication.shared
        let delegate=Studio()
        app.setActivationPolicy(.regular)
        app.delegate=delegate
        withExtendedLifetime(delegate){app.run()}
    }
    let root=Bundle.main.resourceURL!.appendingPathComponent("Studio")
    let storage: URL = {
        let base = FileManager.default.urls(for:.applicationSupportDirectory,in:.userDomainMask)[0]
        let legacy = base.appendingPathComponent("Padutha Theyaga")
        return FileManager.default.fileExists(atPath: legacy.path) ? legacy : base.appendingPathComponent("PaperMic")
    }()
    let home=URL(string:"http://127.0.0.1:7938/")!
    var window:NSWindow!
    var view:WKWebView!
    var task:Process?
    var loaded=false
    var attempts=0
    var waiting=false
    var pendingDownloads:[ObjectIdentifier:WKDownload]=[:]
    var log:FileHandle?

    func applicationDidFinishLaunching(_ n:Notification){
        let main=NSMenu()
        func menu(_ title:String,_ items:[(String,Selector,String)]){
            let top=NSMenuItem()
            main.addItem(top)
            let sub=NSMenu(title:title)
            top.submenu=sub
            for (title,action,key) in items {
                let item=sub.addItem(withTitle:title,action:action,keyEquivalent:key)
                if key=="b" || key=="l" {item.target=self}
            }
        }
        menu("PaperMic",[("About PaperMic",#selector(NSApplication.orderFrontStandardAboutPanel(_:)),""),("Hide PaperMic",#selector(NSApplication.hide(_:)),"h"),("Quit PaperMic",#selector(NSApplication.terminate(_:)),"q")])
        menu("Edit",[("Undo",Selector(("undo:")),"z"),("Cut",#selector(NSText.cut(_:)),"x"),("Copy",#selector(NSText.copy(_:)),"c"),("Paste",#selector(NSText.paste(_:)),"v"),("Select All",#selector(NSText.selectAll(_:)),"a")])
        menu("Studio",[("Open in Browser",#selector(browser),"b"),("Show Studio Data",#selector(folder),"l"),("Minimize",#selector(NSWindow.miniaturize(_:)),"m"),("Close",#selector(NSWindow.performClose(_:)),"w")])
        NSApp.mainMenu=main
        let room=NSScreen.main?.visibleFrame.size ?? NSSize(width:1260,height:900)
        let rect=NSRect(x:0,y:0,width:min(1280,room.width-32),height:min(894,room.height-58))
        window=NSWindow(contentRect:rect,styleMask:[.titled,.closable,.miniaturizable,.resizable],backing:.buffered,defer:false)
        window.title="PaperMic"
        window.minSize=NSSize(width:385,height:600)
        window.delegate=self
        window.isReleasedWhenClosed=false
        window.center()
        let config=WKWebViewConfiguration()
        config.preferences.isElementFullscreenEnabled=true
        config.mediaTypesRequiringUserActionForPlayback=[]
        view=WKWebView(frame:rect,configuration:config)
        view.uiDelegate=self
        view.navigationDelegate=self
        window.contentView=view
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps:true)
        view.loadHTMLString("<body style='background:#faf9f5;display:grid;place-items:center;color:#125851;font:23px Georgia'>Opening PaperMic…</body>",baseURL:nil)
        launch()
    }
    @objc func browser(){if loaded {NSWorkspace.shared.open(home)}}
    @objc func folder(){NSWorkspace.shared.open(storage)}
    func displayIssue(_ message:String) {
        let a=NSAlert()
        a.messageText="PaperMic"
        a.informativeText=message
        a.runModal()
    }
    func launch(){
        let fm=FileManager.default
        let python=root.appendingPathComponent(".runtime/venv/bin/python")
        guard fm.isExecutableFile(atPath:python.path) else{
            displayIssue("Reinstall PaperMic. The local Python environment could not be found.")
            NSApp.terminate(nil)
            return
        }
        let p=Process()
        p.executableURL=python
        p.currentDirectoryURL=root
        p.arguments=[root.appendingPathComponent("server.py").path]
        var env=ProcessInfo.processInfo.environment
        env["PATH"]="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
        env["PT_DATA"]=storage.path
        env["PYTHONDONTWRITEBYTECODE"]="1"
        env["PT_PORT"]="7938"
        env["PT_PARENT"]=String(getpid())
        env["PYTHONNOUSERSITE"]="1"
        env["PYTHONUNBUFFERED"]="1"
        p.environment=env
        let data=storage
        try? fm.createDirectory(at:data,withIntermediateDirectories:true)
        let logFile=data.appendingPathComponent("server.log")
        fm.createFile(atPath:logFile.path,contents:nil)
        log=try? FileHandle(forWritingTo:logFile)
        p.standardOutput=log
        p.standardError=log
        do{
            try p.run()
            task=p
            ready()
        } catch{
            displayIssue(error.localizedDescription)
            NSApp.terminate(nil)
        }
    }
    func ready(){
        attempts+=1
        let url=home.appendingPathComponent("api/health")
        var request=URLRequest(url:url,cachePolicy:.reloadIgnoringLocalCacheData,timeoutInterval:1.2)
        request.setValue("application/json",forHTTPHeaderField:"Accept")
        URLSession.shared.dataTask(with:request){data,_,_ in
            DispatchQueue.main.async{
                if let d=data,let obj=(try? JSONSerialization.jsonObject(with:d)) as? [String:Any],obj["studio"] as? String=="PaperMic",obj["pid"] as? Int32==self.task?.processIdentifier{
                    self.loaded=true
                    self.view.load(URLRequest(url:self.home))
                } else if self.attempts<75 && self.task?.isRunning==true{
                    DispatchQueue.main.asyncAfter(deadline:.now()+0.25){self.ready()}
                } else {
                    self.displayIssue("Could not start the audio engine. Close other instances using port 7938, then reopen this app. Details are in Studio Data/server.log.")
                    NSApp.terminate(nil)
                }
            }
        }.resume()
    }
    func webView(_ webView:WKWebView,runOpenPanelWith parameters:WKOpenPanelParameters,initiatedByFrame frame:WKFrameInfo,completionHandler:@escaping ([URL]?) -> Void){
        let panel=NSOpenPanel()
        panel.allowsMultipleSelection=false
        panel.canChooseDirectories=false
        panel.beginSheetModal(for:window){response in completionHandler(response == .OK ? panel.urls : nil)}
    }
    func webView(_ webView:WKWebView,requestMediaCapturePermissionFor origin:WKSecurityOrigin,initiatedByFrame frame:WKFrameInfo,type:WKMediaCaptureType,decisionHandler:@escaping (WKPermissionDecision)->Void){
        guard origin.host=="127.0.0.1",origin.port==7938,type == .microphone else {decisionHandler(.deny);return}
        AVCaptureDevice.requestAccess(for:.audio){ok in DispatchQueue.main.async{decisionHandler(ok ? .grant : .deny)}}
    }
    func webView(_ webView:WKWebView,decidePolicyFor action:WKNavigationAction,decisionHandler:@escaping (WKNavigationActionPolicy)->Void){
        guard let u=action.request.url else{decisionHandler(.cancel);return}
        if u.scheme=="about" {decisionHandler(.allow);return}
        if action.navigationType == .linkActivated && ["https://huggingface.co/ai4bharat/IndicF5","https://huggingface.co/settings/tokens"].contains(u.absoluteString) {
            NSWorkspace.shared.open(u)
            decisionHandler(.cancel)
            return
        }
        guard u.host=="127.0.0.1" && u.port==7938 else{decisionHandler(.cancel);return}
        decisionHandler(action.shouldPerformDownload ? .download : .allow)
    }
    func webView(_ webView:WKWebView,navigationAction:WKNavigationAction,didBecome download:WKDownload){
        pendingDownloads[ObjectIdentifier(download)]=download
        download.delegate=self
    }
    func download(_ download:WKDownload,decideDestinationUsing response:URLResponse,suggestedFilename:String,completionHandler:@escaping(URL?)->Void){
        let panel=NSSavePanel()
        panel.nameFieldStringValue=suggestedFilename
        panel.canCreateDirectories=true
        panel.beginSheetModal(for:window){result in completionHandler(result == .OK ? panel.url : nil)}
    }
    func downloadDidFinish(_ download:WKDownload){pendingDownloads.removeValue(forKey:ObjectIdentifier(download))}
    func download(_ download:WKDownload,didFailWithError error:Error,resumeData:Data?){
        pendingDownloads.removeValue(forKey:ObjectIdentifier(download))
        if (error as NSError).code != NSURLErrorCancelled {displayIssue(error.localizedDescription)}
    }
    func windowShouldClose(_ sender:NSWindow)->Bool {NSApp.terminate(nil);return false}
    func applicationShouldTerminate(_ sender:NSApplication)->NSApplication.TerminateReply{
        if !loaded{return .terminateNow}
        if waiting{return .terminateLater}
        waiting=true
        let r=URLRequest(url:home.appendingPathComponent("api/state"),cachePolicy:.reloadIgnoringLocalCacheData,timeoutInterval:2)
        URLSession.shared.dataTask(with:r){d,_,_ in
            DispatchQueue.main.async{
                self.waiting=false
                var quit=true
                if let data=d,let obj=(try? JSONSerialization.jsonObject(with:data)) as? [String:Any],obj["running"] is [String:Any]{
                    let a=NSAlert()
                    a.messageText="A recording is still processing"
                    a.informativeText="Quitting now cancels this recording. Finished work will stay in your library."
                    a.addButton(withTitle:"Keep working")
                    a.addButton(withTitle:"Quit and cancel")
                    quit=a.runModal() == .alertSecondButtonReturn
                }
                NSApp.reply(toApplicationShouldTerminate:quit)
            }
        }.resume()
        return .terminateLater
    }
    func applicationWillTerminate(_ note:Notification){
        if let p=task,p.isRunning {p.terminate()}
        try? log?.close()
    }
}
