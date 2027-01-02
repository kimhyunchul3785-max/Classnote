import UIKit
import WebKit

/// 웹의 ‘답안지 PDF’와 ‘인쇄용 PDF’. WKWebView ignores window.print, so the page calls cnApp.print(name) and the app
/// draws it on exact A4 pages (the answer sheet's marks must keep their millimetres) before opening the print sheet.
final class WebPrinter: NSObject, WKScriptMessageHandler {
    static func attach(to web: WKWebView) {
        let scripts = web.configuration.userContentController
        scripts.add(WebPrinter(), name: "cnPrint")
        scripts.addUserScript(WKUserScript(source: "window.cnApp = {print: name => window.webkit.messageHandlers.cnPrint.postMessage(String(name || ''))};",
                                           injectionTime: .atDocumentStart, forMainFrameOnly: true))
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, message.frameInfo.securityOrigin.host == API.host, let web = message.webView else { return }
        let print = UIPrintInteractionController.shared
        let info = UIPrintInfo(dictionary: nil)
        info.outputType = .grayscale
        info.jobName = message.body as? String ?? "Classnote"
        print.printInfo = info
        print.printingItem = WebPrinter.pdf(web)
        let done: UIPrintInteractionController.CompletionHandler = { _, _, _ in
            web.evaluateJavaScript("window.dispatchEvent(new Event('afterprint'))")
        }
        if UIDevice.current.userInterfaceIdiom == .pad {
            print.present(from: CGRect(x: web.bounds.midX, y: web.bounds.midY, width: 1, height: 1), in: web, animated: true, completionHandler: done)
        } else {
            print.present(animated: true, completionHandler: done)
        }
    }

    static func pdf(_ web: WKWebView) -> Data {
        let paper = CGRect(x: 0, y: 0, width: 595.28, height: 841.89)
        let pages = Paper(paper)
        pages.addPrintFormatter(web.viewPrintFormatter(), startingAtPageAt: 0)
        let data = NSMutableData()
        UIGraphicsBeginPDFContextToData(data, paper, nil)
        pages.prepare(forDrawingPages: NSRange(location: 0, length: pages.numberOfPages))
        for index in 0..<pages.numberOfPages {
            UIGraphicsBeginPDFPage()
            pages.drawPage(at: index, in: paper)
        }
        UIGraphicsEndPDFContext()
        return data as Data
    }

    private final class Paper: UIPrintPageRenderer {
        private let rect: CGRect
        init(_ rect: CGRect) { self.rect = rect; super.init() }
        override var paperRect: CGRect { rect }
        override var printableRect: CGRect { rect }
    }
}

#if DEBUG
import SwiftUI

/// CI only (-printcheck): prints a page with the answer sheet's corner marks and stores Documents/print.pdf,
/// so the workflow can measure where the marks landed.
struct PrintCheck: UIViewRepresentable {
    func makeCoordinator() -> Loader { Loader() }
    func makeUIView(context: Context) -> WKWebView {
        let web = WKWebView()
        web.navigationDelegate = context.coordinator
        web.loadHTMLString(PrintCheck.html, baseURL: nil)
        return web
    }
    func updateUIView(_ uiView: WKWebView, context: Context) {}

    final class Loader: NSObject, WKNavigationDelegate {
        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            DispatchQueue.main.asyncAfter(deadline: .now() + 1) {
                let folder = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
                try? WebPrinter.pdf(webView).write(to: folder.appendingPathComponent("print.pdf"))
            }
        }
    }
    static let html = """
    <!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>
    body{margin:0}.print{display:none}
    @page sheet{size:A4;margin:0}
    @media print{.screen{display:none}.print{display:block}
    .page{page:sheet;break-after:page;position:relative;width:210mm;height:296mm;overflow:hidden}.page:last-child{break-after:auto}
    .page i{position:absolute;width:5mm;height:5mm;background:#000;-webkit-print-color-adjust:exact}
    i:nth-of-type(1){top:5mm;left:5mm}i:nth-of-type(2){top:5mm;right:5mm}i:nth-of-type(3){bottom:5mm;left:5mm}i:nth-of-type(4){bottom:5mm;right:5mm}}
    </style></head><body><p class="screen">screen</p><div class="print"><section class="page"><i></i><i></i><i></i><i></i></section><section class="page"><i></i><i></i><i></i><i></i></section></div></body></html>
    """
}
#endif
