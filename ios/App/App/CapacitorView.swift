import SwiftUI
import UIKit
import Capacitor
import WidgetKit

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        MainViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

/// Bridge controller that registers the app's local plugins.
class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(GlassTabBarPlugin())
        bridge?.registerPluginInstance(WidgetBridgePlugin())
        bridge?.registerPluginInstance(TipJarPlugin())
        bridge?.registerPluginInstance(LiveSessionPlugin())
    }
}

// MARK: - Widget bridge

/// Hands the widget its snapshot (JSON from src/streak.ts) through the App Group, then refreshes it.
@objc(WidgetBridgePlugin)
public class WidgetBridgePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "WidgetBridgePlugin"
    public let jsName = "WidgetBridge"
    public let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "update", returnType: CAPPluginReturnPromise)]

    @objc func update(_ call: CAPPluginCall) {
        guard let json = call.getString("json") else { return call.reject("Missing json") }
        guard let defaults = UserDefaults(suiteName: "group.com.moha.tricktrack") else { return call.reject("No App Group") }
        if defaults.string(forKey: "snapshot") != json {
            defaults.set(json, forKey: "snapshot")
            WidgetCenter.shared.reloadAllTimelines()
        }
        call.resolve()
    }
}

// MARK: - Plugin

/// Native Liquid Glass tab bar driven by the web app (routes stay in JS).
/// JS: configure({ tabs: [{ key, label, symbol }] }), update({ active, live, visible, collapsed }),
/// listener "select" → { key }.
@objc(GlassTabBarPlugin)
public class GlassTabBarPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "GlassTabBarPlugin"
    public let jsName = "GlassTabBar"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "configure", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "update", returnType: CAPPluginReturnPromise),
    ]

    private var bar: (UIView & TabBarHost)?

    @objc func configure(_ call: CAPPluginCall) {
        let raw = call.getArray("tabs", JSObject.self) ?? []
        let tabs = raw.compactMap { o -> GlassTabBarView.Tab? in
            guard let key = o["key"] as? String, let label = o["label"] as? String, let symbol = o["symbol"] as? String else { return nil }
            return .init(key: key, label: label, symbol: symbol)
        }
        DispatchQueue.main.async {
            guard let host = self.bridge?.viewController?.view else { return call.reject("No host view") }
            self.bar?.removeFromSuperview()
            // iOS 26+: the system tab bar, for Apple's Liquid Glass selection lens (drag, stretch, magnify).
            let bar: UIView & TabBarHost
            if #available(iOS 26.0, *) { bar = SystemTabBarView(tabs: tabs) } else { bar = GlassTabBarView(tabs: tabs) }
            bar.onSelect = { [weak self] key in self?.notifyListeners("select", data: ["key": key]) }
            bar.install(in: host)
            self.bar = bar
            call.resolve()
        }
    }

    @objc func update(_ call: CAPPluginCall) {
        let active = call.getInt("active") ?? -1
        let live = call.getBool("live") ?? false
        let visible = call.getBool("visible") ?? true
        let collapsed = call.getBool("collapsed") ?? false
        DispatchQueue.main.async {
            self.bar?.apply(active: active, live: live, visible: visible, collapsed: collapsed)
            call.resolve()
        }
    }
}

// MARK: - Views

protocol TabBarHost: AnyObject {
    var onSelect: ((String) -> Void)? { get set }
    func install(in host: UIView)
    func apply(active: Int, live: Bool, visible: Bool, collapsed: Bool)
}

/// The system UITabBar (iOS 26+): Liquid Glass bar and selection lens drawn by UIKit,
/// exactly like Apple's apps, Instagram or WhatsApp. Routes stay in JS.
@available(iOS 26.0, *)
final class SystemTabBarView: UIView, TabBarHost, UITabBarDelegate {
    var onSelect: ((String) -> Void)?

    private static let ink = UIColor(red: 11 / 255, green: 10 / 255, blue: 16 / 255, alpha: 1)
    private static let live = UIColor(red: 34 / 255, green: 197 / 255, blue: 94 / 255, alpha: 1)
    private static let shrunk: CGFloat = 0.86

    private let tabs: [GlassTabBarView.Tab]
    private let bar = UITabBar()
    private var collapsed = false
    private var reduceMotion: Bool { UIAccessibility.isReduceMotionEnabled }

    init(tabs: [GlassTabBarView.Tab]) {
        self.tabs = tabs
        super.init(frame: .zero)
        bar.items = tabs.enumerated().map { i, t in
            let item = UITabBarItem(title: t.label, image: UIImage(systemName: t.symbol), tag: i)
            item.accessibilityIdentifier = t.key
            return item
        }
        bar.delegate = self
        bar.tintColor = Self.ink
        bar.unselectedItemTintColor = Self.ink.withAlphaComponent(0.7)
        // The app is always light (Violet Ink): keep dark ink on the glass, never white.
        overrideUserInterfaceStyle = .light
        let appearance = UITabBarAppearance()
        for layout in [appearance.stackedLayoutAppearance, appearance.inlineLayoutAppearance, appearance.compactInlineLayoutAppearance] {
            layout.normal.iconColor = Self.ink.withAlphaComponent(0.7)
            layout.normal.titleTextAttributes = [.foregroundColor: Self.ink.withAlphaComponent(0.7)]
            layout.selected.iconColor = Self.ink
            layout.selected.titleTextAttributes = [.foregroundColor: Self.ink]
            layout.normal.badgeBackgroundColor = Self.live
        }
        bar.standardAppearance = appearance
        bar.translatesAutoresizingMaskIntoConstraints = false
        addSubview(bar)
        NSLayoutConstraint.activate([
            bar.leadingAnchor.constraint(equalTo: leadingAnchor),
            bar.trailingAnchor.constraint(equalTo: trailingAnchor),
            bar.topAnchor.constraint(equalTo: topAnchor),
            bar.bottomAnchor.constraint(equalTo: bottomAnchor),
        ])
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }

    func install(in host: UIView) {
        translatesAutoresizingMaskIntoConstraints = false
        host.addSubview(self)
        NSLayoutConstraint.activate([
            leadingAnchor.constraint(equalTo: host.leadingAnchor),
            trailingAnchor.constraint(equalTo: host.trailingAnchor),
            bottomAnchor.constraint(equalTo: host.bottomAnchor),
        ])
    }

    // Taps outside the glass capsule reach the page underneath.
    override func point(inside point: CGPoint, with event: UIEvent?) -> Bool {
        bar.point(inside: convert(point, to: bar), with: event)
    }

    func tabBar(_ tabBar: UITabBar, didSelect item: UITabBarItem) {
        guard tabs.indices.contains(item.tag) else { return }
        onSelect?(tabs[item.tag].key)
    }

    func apply(active: Int, live: Bool, visible: Bool, collapsed newCollapsed: Bool) {
        let items = bar.items ?? []
        let target = items.indices.contains(active) ? items[active] : nil
        if bar.selectedItem !== target { bar.selectedItem = target }
        // Live session: a small green dot on the Session tab.
        if let session = tabs.firstIndex(where: { $0.key == "/session" }), items.indices.contains(session) {
            items[session].badgeValue = live ? "" : nil
            items[session].badgeColor = Self.live
        }

        let duration = reduceMotion ? 0 : 0.24
        if isHidden == visible {
            if visible { isHidden = false }
            UIView.animate(withDuration: duration, animations: { self.alpha = visible ? 1 : 0 }) { _ in
                if !visible { self.isHidden = true }
            }
        }
        if newCollapsed != collapsed {
            collapsed = newCollapsed
            UIView.animate(withDuration: duration, delay: 0, options: [.curveEaseOut, .beginFromCurrentState]) {
                let s = self.collapsed ? Self.shrunk : 1
                self.transform = CGAffineTransform(translationX: 0, y: self.bounds.height * (1 - s) / 2).scaledBy(x: s, y: s)
            }
        }
    }
}


/// Floating capsule of Liquid Glass (iOS 26+, frosted material before).
/// Shrinks while the page scrolls down, all tabs staying in reach; the selection slides without bounce.
final class GlassTabBarView: UIView, TabBarHost {
    struct Tab { let key: String; let label: String; let symbol: String }

    private static let height: CGFloat = 62
    private static let pad: CGFloat = 5
    private static let shrunk: CGFloat = 0.82
    private static let ink = UIColor(red: 11 / 255, green: 10 / 255, blue: 16 / 255, alpha: 1)
    private static let inkSoft = ink.withAlphaComponent(0.75)

    var onSelect: ((String) -> Void)?

    private let tabs: [Tab]
    private let surface: UIVisualEffectView
    private let pill = UIView()
    private var buttons: [UIControl] = []
    private var icons: [UIImageView] = []
    private var labels: [UILabel] = []
    private let liveDot = UIView()
    private var active = -1
    private var collapsed = false
    private var pillLeading: NSLayoutConstraint?

    private var reduceMotion: Bool { UIAccessibility.isReduceMotionEnabled }

    init(tabs: [Tab]) {
        self.tabs = tabs
        if #available(iOS 26.0, *) {
            // No effect yet: UIKit drops a glass effect set before the view is on screen,
            // laid out and visible (same fix as expo-glass-effect, used by bitwise).
            surface = UIVisualEffectView(effect: nil)
        } else {
            surface = UIVisualEffectView(effect: UIBlurEffect(style: .systemUltraThinMaterialLight))
        }
        super.init(frame: .zero)
        build()
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }

    func install(in host: UIView) {
        translatesAutoresizingMaskIntoConstraints = false
        host.addSubview(self)
        let width = widthAnchor.constraint(equalTo: host.widthAnchor, constant: -40)
        width.priority = .defaultHigh
        let bottom = bottomAnchor.constraint(equalTo: host.safeAreaLayoutGuide.bottomAnchor, constant: 8)
        bottom.priority = .defaultHigh
        NSLayoutConstraint.activate([
            centerXAnchor.constraint(equalTo: host.centerXAnchor),
            width,
            widthAnchor.constraint(lessThanOrEqualToConstant: 440),
            heightAnchor.constraint(equalToConstant: Self.height),
            bottom,
            bottomAnchor.constraint(lessThanOrEqualTo: host.bottomAnchor, constant: -10),
        ])
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        updatePill(animated: false)
        installGlassIfReady()
    }

    override func didMoveToWindow() {
        super.didMoveToWindow()
        if window == nil { stopWaitingForGlass() } else { setNeedsLayout() }
    }

    // MARK: Liquid Glass installation

    private var glassInstalled = false
    private var glassLink: CADisplayLink?

    /// Renderable = in a window, laid out, not hidden, and visibly opaque along the whole superview chain.
    private var glassRenderable: Bool {
        guard window != nil, bounds.width > 0, bounds.height > 0 else { return false }
        var opacity: CGFloat = 1
        var view: UIView? = self
        while let v = view {
            if v.isHidden { return false }
            opacity *= v.alpha
            view = v.superview
        }
        return opacity > 0.02
    }

    private func installGlassIfReady() {
        guard #available(iOS 26.0, *), !glassInstalled else { return }
        guard glassRenderable else { waitForGlass(); return }
        stopWaitingForGlass()
        glassInstalled = true
        // Tear down any stale effect first, otherwise re-assigning does not render.
        surface.effect = UIVisualEffect()
        let glass = UIGlassEffect(style: .regular)
        glass.isInteractive = true
        surface.effect = glass
    }

    /// Re-applies the glass (after the bar was hidden), once it is renderable again.
    private func reinstallGlass() {
        guard #available(iOS 26.0, *) else { return }
        glassInstalled = false
        setNeedsLayout()
    }

    private func waitForGlass() {
        guard glassLink == nil else { return }
        let link = CADisplayLink(target: GlassLinkProxy(self), selector: #selector(GlassLinkProxy.tick))
        link.add(to: .main, forMode: .common)
        glassLink = link
    }

    fileprivate func glassTick() {
        if glassRenderable { setNeedsLayout() }
    }

    private func stopWaitingForGlass() {
        glassLink?.invalidate()
        glassLink = nil
    }

    deinit { glassLink?.invalidate() }

    private func build() {
        accessibilityTraits = .tabBar
        surface.translatesAutoresizingMaskIntoConstraints = false
        if #available(iOS 26.0, *) {
            // Real Liquid Glass: let the effect own its capsule shape, edge lensing, specular highlights and shadow.
            // Clipping the layer (cornerRadius + clipsToBounds) flattens it into a plain blur.
            surface.cornerConfiguration = .capsule()
        } else {
            surface.clipsToBounds = true
            surface.layer.cornerRadius = Self.height / 2
            surface.layer.cornerCurve = .continuous
            surface.layer.borderWidth = 0.5
            surface.layer.borderColor = Self.ink.withAlphaComponent(0.12).cgColor
            surface.backgroundColor = UIColor.white.withAlphaComponent(0.35)
        }
        addSubview(surface)
        NSLayoutConstraint.activate([
            surface.leadingAnchor.constraint(equalTo: leadingAnchor),
            surface.trailingAnchor.constraint(equalTo: trailingAnchor),
            surface.topAnchor.constraint(equalTo: topAnchor),
            surface.bottomAnchor.constraint(equalTo: bottomAnchor),
        ])
        if #unavailable(iOS 26.0) {
            layer.shadowColor = Self.ink.cgColor
            layer.shadowOpacity = 0.12
            layer.shadowRadius = 16
            layer.shadowOffset = CGSize(width: 0, height: 6)
        }

        let content = surface.contentView
        pill.backgroundColor = Self.ink.withAlphaComponent(0.09)
        if #available(iOS 26.0, *) {
            pill.cornerConfiguration = .capsule()
        } else {
            pill.layer.cornerRadius = (Self.height - Self.pad * 2) / 2
            pill.layer.cornerCurve = .continuous
        }
        pill.isUserInteractionEnabled = false
        pill.alpha = 0
        content.addSubview(pill)

        let stack = UIStackView()
        stack.axis = .horizontal
        stack.distribution = .fillEqually
        stack.translatesAutoresizingMaskIntoConstraints = false
        content.addSubview(stack)
        NSLayoutConstraint.activate([
            stack.leadingAnchor.constraint(equalTo: content.leadingAnchor, constant: Self.pad),
            stack.trailingAnchor.constraint(equalTo: content.trailingAnchor, constant: -Self.pad),
            stack.topAnchor.constraint(equalTo: content.topAnchor, constant: Self.pad),
            stack.bottomAnchor.constraint(equalTo: content.bottomAnchor, constant: -Self.pad),
        ])

        for (i, tab) in tabs.enumerated() {
            let control = UIControl()
            control.isAccessibilityElement = true
            control.accessibilityLabel = tab.label
            control.accessibilityTraits = .button
            control.tag = i
            control.addTarget(self, action: #selector(tapped(_:)), for: .touchUpInside)

            let config = UIImage.SymbolConfiguration(pointSize: 19, weight: .semibold)
            let icon = UIImageView(image: UIImage(systemName: tab.symbol, withConfiguration: config))
            icon.contentMode = .center
            icon.tintColor = Self.inkSoft
            let label = UILabel()
            label.text = tab.label
            label.font = .systemFont(ofSize: 11, weight: .semibold)
            label.textColor = Self.inkSoft
            label.textAlignment = .center
            label.adjustsFontSizeToFitWidth = true
            label.minimumScaleFactor = 0.8

            let column = UIStackView(arrangedSubviews: [icon, label])
            column.axis = .vertical
            column.alignment = .center
            column.spacing = 3
            column.isUserInteractionEnabled = false
            column.translatesAutoresizingMaskIntoConstraints = false
            control.addSubview(column)
            NSLayoutConstraint.activate([
                column.centerXAnchor.constraint(equalTo: control.centerXAnchor),
                column.centerYAnchor.constraint(equalTo: control.centerYAnchor),
                column.leadingAnchor.constraint(greaterThanOrEqualTo: control.leadingAnchor, constant: 2),
                icon.heightAnchor.constraint(equalToConstant: 24),
            ])
            stack.addArrangedSubview(control)
            buttons.append(control)
            icons.append(icon)
            labels.append(label)

            if tab.key == "/session" {
                liveDot.backgroundColor = UIColor(red: 34 / 255, green: 197 / 255, blue: 94 / 255, alpha: 1)
                liveDot.layer.cornerRadius = 4.5
                liveDot.layer.borderWidth = 1
                liveDot.layer.borderColor = Self.ink.cgColor
                liveDot.isHidden = true
                liveDot.translatesAutoresizingMaskIntoConstraints = false
                control.addSubview(liveDot)
                NSLayoutConstraint.activate([
                    liveDot.widthAnchor.constraint(equalToConstant: 9),
                    liveDot.heightAnchor.constraint(equalToConstant: 9),
                    liveDot.centerXAnchor.constraint(equalTo: icon.trailingAnchor, constant: 2),
                    liveDot.centerYAnchor.constraint(equalTo: icon.topAnchor, constant: 2),
                ])
            }
        }
    }

    @objc private func tapped(_ sender: UIControl) {
        let i = sender.tag
        if i != active { UIImpactFeedbackGenerator(style: .light).impactOccurred() }
        onSelect?(tabs[i].key)
    }

    func apply(active newActive: Int, live: Bool, visible: Bool, collapsed newCollapsed: Bool) {
        let changed = newActive != active
        active = newActive
        for (i, icon) in icons.enumerated() {
            let on = i == active
            icon.tintColor = on ? Self.ink : Self.inkSoft
            labels[i].textColor = on ? Self.ink : Self.inkSoft
            labels[i].font = .systemFont(ofSize: 11, weight: on ? .bold : .semibold)
            buttons[i].accessibilityTraits = on ? [.button, .selected] : .button
        }
        liveDot.isHidden = !live
        updatePill(animated: changed)

        let duration = reduceMotion ? 0 : 0.24
        if isHidden == visible {
            if visible { isHidden = false }
            UIView.animate(withDuration: duration, animations: { self.alpha = visible ? 1 : 0 }) { _ in
                if visible { self.reinstallGlass() } else { self.isHidden = true }
            }
        }
        if newCollapsed != collapsed {
            collapsed = newCollapsed
            UIView.animate(withDuration: duration, delay: 0, options: [.curveEaseOut, .beginFromCurrentState]) {
                // Shrink towards the bottom edge.
                let s = self.collapsed ? Self.shrunk : 1
                self.transform = CGAffineTransform(translationX: 0, y: Self.height * (1 - s) / 2).scaledBy(x: s, y: s)
                self.labels.forEach { $0.alpha = self.collapsed ? 0 : 1 }
            }
        }
    }

    private func updatePill(animated: Bool) {
        guard !buttons.isEmpty else { return }
        // The tab stack lays out after this view: settle it first so the slot frames are current.
        surface.contentView.layoutIfNeeded()
        guard active >= 0, active < buttons.count else {
            pill.alpha = 0
            return
        }
        let button = buttons[active]
        guard button.bounds.width > 0 else { return }
        let slot = button.convert(button.bounds, to: surface.contentView)
        let target = CGRect(x: slot.minX, y: Self.pad, width: slot.width, height: Self.height - Self.pad * 2)
        let move = {
            self.pill.frame = target
            self.pill.alpha = 1
        }
        if animated && !reduceMotion && pill.alpha > 0 {
            UIView.animate(withDuration: 0.26, delay: 0, options: [.curveEaseOut, .beginFromCurrentState], animations: move)
        } else {
            move()
        }
    }
}

/// Weak target for the CADisplayLink, so the link never retains the bar.
private final class GlassLinkProxy: NSObject {
    private weak var bar: GlassTabBarView?
    init(_ bar: GlassTabBarView) { self.bar = bar }
    @objc func tick() { bar?.glassTick() }
}
