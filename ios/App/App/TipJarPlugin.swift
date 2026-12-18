import Foundation
import Capacitor
import StoreKit

/// Optional tips (consumable in-app purchases, StoreKit 2). The app stays fully usable without them.
/// JS (src/tips.ts):
///   products() -> { products: [{ id, displayPrice, displayName }] }   empty when the store is unavailable
///   purchase({ id }) -> { status: 'success' | 'cancelled' | 'pending' }
///   listener "tip" → { id }   a pending purchase (Ask to Buy, SCA) completed later
@objc(TipJarPlugin)
public class TipJarPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "TipJarPlugin"
    public let jsName = "TipJar"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "products", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "purchase", returnType: CAPPluginReturnPromise),
    ]

    static let ids = ["com.moha.tricktrack.tip.small", "com.moha.tricktrack.tip.medium", "com.moha.tricktrack.tip.large"]

    private var updates: Task<Void, Never>?
    private var cache: [String: Product] = [:]

    override public func load() {
        // Transactions finished outside purchase() (pending approvals, interrupted purchases).
        updates = Task.detached { [weak self] in
            for await result in Transaction.updates {
                // Finish unverified ones too (tips unlock nothing), or StoreKit re-delivers them forever.
                guard case .verified(let transaction) = result else {
                    if case .unverified(let transaction, _) = result { await transaction.finish() }
                    continue
                }
                await transaction.finish()
                if Self.ids.contains(transaction.productID) {
                    self?.notifyListeners("tip", data: ["id": transaction.productID])
                }
            }
        }
    }

    deinit { updates?.cancel() }

    @MainActor private func fetch(_ ids: [String]) async throws -> [Product] {
        let products = try await Product.products(for: ids)
        for p in products { cache[p.id] = p }
        return products
    }

    @objc func products(_ call: CAPPluginCall) {
        Task { @MainActor in
            do {
                let list = try await self.fetch(Self.ids).sorted { $0.price < $1.price }
                call.resolve(["products": list.map { ["id": $0.id, "displayPrice": $0.displayPrice, "displayName": $0.displayName] as JSObject }])
            } catch {
                call.resolve(["products": [JSObject]()])
            }
        }
    }

    @objc func purchase(_ call: CAPPluginCall) {
        guard let id = call.getString("id"), Self.ids.contains(id) else { return call.reject("Unknown product") }
        Task { @MainActor in
            do {
                var product = self.cache[id]
                if product == nil { product = try await self.fetch([id]).first }
                guard let product else { return call.reject("Product unavailable") }
                switch try await product.purchase() {
                case .success(let verification):
                    guard case .verified(let transaction) = verification else {
                        if case .unverified(let transaction, _) = verification { await transaction.finish() }
                        return call.reject("Unverified transaction")
                    }
                    await transaction.finish()
                    call.resolve(["status": "success"])
                case .pending:
                    call.resolve(["status": "pending"])
                case .userCancelled:
                    call.resolve(["status": "cancelled"])
                @unknown default:
                    call.resolve(["status": "cancelled"])
                }
            } catch {
                call.reject(error.localizedDescription)
            }
        }
    }
}
