import 'package:drift/native.dart';

import 'package:clubbar_terminal/database/database.dart';
import 'package:clubbar_terminal/generated/terminal.swagger.dart';
import 'package:clubbar_terminal/repository/members_repository.dart';
import 'package:clubbar_terminal/repository/products_repository.dart';

/// The cards the walkthrough taps on the reader.
const String kJanaCard = 'walkthrough-card-jana';
const String kTimCard = 'walkthrough-card-tim';
const String kMaxCard = 'walkthrough-card-max';

const String kJanaId = 'wt-member-jana';

final DateTime _seededAt = DateTime.parse('2025-02-01T10:00:00Z');

Category _category(String id, String icon, String de, String en) => Category(
  id: id,
  names: {'de': de, 'en': en},
  iconName: icon,
  isActive: true,
  createdAt: _seededAt,
  updatedAt: _seededAt,
);

Product _product(
  String id,
  String categoryId,
  String icon,
  String de,
  String en,
  int priceCents, {
  int? volumeMl,
  int? minAge,
}) => Product(
  id: id,
  iconName: icon,
  categoryId: categoryId,
  names: {'de': de, 'en': en},
  descriptions: null,
  priceCents: priceCents,
  volumeMl: volumeMl,
  minAge: minAge,
  isActive: true,
  createdAt: _seededAt,
  updatedAt: _seededAt,
);

Member _member(
  String id,
  String cardUid,
  String firstName,
  String lastName,
  DateTime dateOfBirth,
) => Member(
  id: id,
  cardUid: cardUid,
  firstName: firstName,
  lastName: lastName,
  dateOfBirth: dateOfBirth,
  preferredLanguage: 'de',
  isActive: true,
  isSepaValid: true,
  createdAt: _seededAt,
  updatedAt: _seededAt,
);

/// A small club's bar: three categories, twelve products, three members.
///
/// - **Jana Schmidt** is an adult with 18,50 € on her tab — the member the
///   buying loop and the "my Deckel" clip follow. [janaHistory] is what that
///   tab is made of.
/// - **Tim Berger** turned fifteen today, so he is under the age the beers
///   require on whatever day this runs (ADR-0045).
/// - **Max Müller** is at 82 € of the club's 100 € ceiling, inside the
///   warning band and one round away from the limit (ADR-0047).
Future<ClubBarDatabase> createWalkthroughDatabase() async {
  final db = ClubBarDatabase.forTesting(NativeDatabase.memory());
  final products = ProductsRepository(db);
  final members = MembersRepository(db);

  await products.upsertCategories([
    _category('wt-cat-drinks', 'beer-pils', 'Getränke', 'Drinks'),
    _category('wt-cat-snacks', 'food-bretzel', 'Snacks', 'Snacks'),
    _category('wt-cat-sauna', 'sauna-token', 'Sauna', 'Sauna'),
  ]);

  await products.upsertProducts([
    _product(
      'wt-prod-pils',
      'wt-cat-drinks',
      'beer-pils',
      'Pils',
      'Pils',
      350,
      volumeMl: 500,
      minAge: 16,
    ),
    _product(
      'wt-prod-weizen',
      'wt-cat-drinks',
      'beer-weizen',
      'Weizen',
      'Wheat beer',
      380,
      volumeMl: 500,
      minAge: 16,
    ),
    _product(
      'wt-prod-radler',
      'wt-cat-drinks',
      'beer-radler',
      'Radler',
      'Shandy',
      300,
      volumeMl: 500,
      minAge: 16,
    ),
    _product(
      'wt-prod-water',
      'wt-cat-drinks',
      'water-small',
      'Wasser',
      'Water',
      150,
      volumeMl: 330,
    ),
    _product(
      'wt-prod-apfelschorle',
      'wt-cat-drinks',
      'spritzer-apple',
      'Apfelschorle',
      'Apple spritzer',
      200,
      volumeMl: 500,
    ),
    _product(
      'wt-prod-coffee',
      'wt-cat-drinks',
      'coffee',
      'Kaffee',
      'Coffee',
      200,
    ),
    _product(
      'wt-prod-pretzel',
      'wt-cat-snacks',
      'food-bretzel',
      'Brezel',
      'Pretzel',
      250,
    ),
    _product(
      'wt-prod-nuts',
      'wt-cat-snacks',
      'food-crackers',
      'Erdnüsse',
      'Peanuts',
      150,
    ),
    _product(
      'wt-prod-chips',
      'wt-cat-snacks',
      'food-crisps',
      'Chips',
      'Crisps',
      200,
    ),
    _product(
      'wt-prod-sauna-session',
      'wt-cat-sauna',
      'sauna-session',
      'Sauna-Session',
      'Sauna session',
      500,
    ),
    _product(
      'wt-prod-sauna-towel',
      'wt-cat-sauna',
      'sauna-towel',
      'Handtuch-Verleih',
      'Towel rental',
      200,
    ),
    _product(
      'wt-prod-sauna-aufguss',
      'wt-cat-sauna',
      'sauna-infusion',
      'Aufguss-Event',
      'Infusion event',
      300,
    ),
  ]);

  final today = DateTime.now();
  await members.upsertMembers([
    _member(kJanaId, kJanaCard, 'Jana', 'Schmidt', DateTime(1990, 5, 12)),
    _member(
      'wt-member-tim',
      kTimCard,
      'Tim',
      'Berger',
      DateTime(today.year - 15, today.month, today.day),
    ),
    _member('wt-member-max', kMaxCard, 'Max', 'Müller', DateTime(1978, 11, 3)),
  ]);
  await members.updateMemberBalance(kJanaId, 1850);
  await members.updateMemberBalance('wt-member-max', 8200);

  return db;
}

/// Jana's last two evenings at the bar, as the backend reports them: synced
/// bookings, adding up to the 18,50 € her tab stands at.
List<TransactionHistoryResponse$Transactions$Item> janaHistory() {
  final today = DateTime.now();
  DateTime at(int daysAgo, int hour, int minute) =>
      DateTime(today.year, today.month, today.day - daysAgo, hour, minute);

  var counter = 0;
  TransactionHistoryResponse$Transactions$Item purchase(
    String productId,
    String name,
    String icon,
    int amountCents,
    DateTime when, {
    int? volumeMl,
  }) {
    counter++;
    return TransactionHistoryResponse$Transactions$Item(
      id: 'wt-txn-${counter.toString().padLeft(3, '0')}',
      amountCents: amountCents,
      type: TransactionHistoryResponse$Transactions$ItemType.purchase,
      productId: productId,
      productName: name,
      productVolumeMl: volumeMl,
      productIcon: icon,
      createdAt: when.toUtc(),
    );
  }

  return [
    purchase(
      'wt-prod-pils',
      'Pils',
      'beer-pils',
      350,
      at(1, 21, 40),
      volumeMl: 500,
    ),
    purchase(
      'wt-prod-pils',
      'Pils',
      'beer-pils',
      350,
      at(1, 21, 5),
      volumeMl: 500,
    ),
    purchase('wt-prod-pretzel', 'Brezel', 'food-bretzel', 250, at(1, 20, 15)),
    purchase(
      'wt-prod-apfelschorle',
      'Apfelschorle',
      'spritzer-apple',
      200,
      at(3, 19, 45),
      volumeMl: 500,
    ),
    purchase(
      'wt-prod-apfelschorle',
      'Apfelschorle',
      'spritzer-apple',
      200,
      at(3, 19, 10),
      volumeMl: 500,
    ),
    purchase(
      'wt-prod-sauna-session',
      'Sauna-Session',
      'sauna-session',
      500,
      at(3, 18, 30),
    ),
  ];
}
