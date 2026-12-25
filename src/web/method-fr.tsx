// SPDX-License-Identifier: GPL-3.0-or-later
import { SimulationTable } from './components/SimulationTable.tsx';
import { LINKS, TRAINING_STUDY } from './sources.ts';

/** Same sections and same numbers as method-en.tsx. Change both together. */
export function MethodFr() {
  return (
    <>
      <h1>Méthode et limites</h1>

      <h2>1. Ce que cet outil ne doit pas faire</h2>
      <div class="notice-bar">
        <strong>Ne pas utiliser pour</strong>
        <ul>
          <li>diagnostiquer ou traiter un enfant ;</li>
          <li>des enfants de 60 mois ou plus, ou des adultes ;</li>
          <li>décider du salaire ou du renvoi des enquêteurs ;</li>
          <li>remplacer un responsable d’enquête, ou accepter ou refuser une enquête sur son score.</li>
        </ul>
      </div>
      <p>
        Aucun épidémiologiste de la nutrition n’a encore relu cet outil, et aucune enquête de terrain ne l’a
        utilisé. L’alerte d’orientation ne couvre que le périmètre brachial (PB) inférieur à 115 mm et les
        œdèmes notés, parmi les lignes lisibles. Elle ne pose pas de diagnostic, et son silence ne veut pas
        dire qu’un enfant va bien. La page <a href="./proof">Preuve</a> exécute les 114 contrôles dans votre
        navigateur.
      </p>

      <h2>2. Ce que deviennent les valeurs inutilisables</h2>
      <p>
        Un poids hors de 0,5–60 kg, une taille hors de 35–150 cm, un PB hors de 50–350 mm, un code comme 999
        et tout ce qui n’est ni un nombre ni une date comptent comme manquants. Chaque valeur est citée avec
        sa ligne. Si plus de 5&nbsp;% d’une colonne disparaît ainsi (et au moins trois valeurs), aucun
        résultat ne s’affiche avant votre réponse. Une colonne qui mélange mètres et centimètres, grammes et
        kilogrammes, ou millimètres et centimètres bloque aussi, et seules les lignes concernées sont
        converties. Ces limites sont les nôtres.
      </p>
      <p>
        Si l’âge manque, l’enfant est gardé quand il mesure de 65 à 110 cm, ce qui remplace les 6–59 mois.
        Sans colonne d’œdèmes, l’outil dit que les cas d’œdème ne sont pas comptés.
      </p>

      <h2>3. Unités, âge et z-scores OMS 2006</h2>
      <p>
        Les unités internes sont le kg, le cm et le jour entier (le PB est gardé en mm et converti en cm
        seulement pour le PB pour l’âge). Les âges en mois deviennent des jours par{' '}
        <code class="num">floor(mois × 30,4375 + 0,5)</code>, comme dans le paquet R <code>anthro</code> de
        l’OMS. À partir de 60,0 mois, aucun indice n’est calculé.
      </p>
      <p>
        On ajoute 0,7 cm aux enfants mesurés debout avant 731 jours (et à partir de 9 mois), et on retire 0,7
        cm aux enfants mesurés couchés à partir de 731 jours. Les scores suivent la méthode LMS restreinte (
        <code class="num">z = ((y/M)^L − 1) / (S × L)</code>), avec des queues linéaires au-delà de ±3
        écarts-types pour le poids pour l’âge, le poids pour la taille, l’IMC pour l’âge et le PB, jamais pour
        la taille pour l’âge. Ils sont arrondis à deux décimales, les demis vers le chiffre pair. La table
        poids-taille se choisit selon l’âge, selon la position notée, à 87 cm ou à 85 cm ; une ligne compare
        tous ces choix.
      </p>

      <h2>4. Deux jeux de limites, et les cas sévères que l’un d’eux cache</h2>
      <p>
        <strong>Limites fixes (règle OMS) :</strong> TAZ ±6, PAZ de −6 à +5, PTZ ±5, IMC ±5.{' '}
        <strong>Limites autour de la moyenne (règle SMART) :</strong> moyenne simple ± 3,0 unités z, calculée
        une fois avant toute exclusion. Quand la moyenne moins 3 atteint −3 ou plus, ces limites écartent tous
        les PTZ inférieurs à −3. Les œdèmes restent comptés comme sévères. Comparez avec les effectifs des
        limites fixes et regardez les lignes écartées.
      </p>

      <h2>5. Contrôles de plausibilité, avec et sans points</h2>
      <p>
        Les dix contrôles suivent le guide SMART de vérification de plausibilité (octobre 2015, tableau
        récapitulatif p. 6 ; total de 0 à 9 excellent, 10 à 14 bon, 15 à 24 acceptable, 25 ou plus
        problématique ; masqué sous 100 enfants). Le groupe de travail OMS/UNICEF déconseille de juger une
        enquête par un score (guide rapide du WHO Anthro Survey Analyser, annexe, pp. 63–64). Les sept vues
        sans points sont donc placées à côté, et aucune enquête n’est déclarée acceptable ou non.
      </p>

      <h2>6. Ce soir, équipe par équipe, et ce qui échappe</h2>
      <p>
        Jusqu’à six tests sont faits par équipe ou grappe d’au moins 20 mesures utilisables : trop d’enfants
        hors limites, dispersion trop large ou trop étroite, et derniers chiffres inégaux du poids, de la
        taille et du PB. L’ajustement de Holm couvre tous les tests de la soirée. Le décompte part du premier
        jour ; la soirée seule est donnée à côté, pour voir si une équipe s’est corrigée. Sous 20 enfants,
        vous voyez simplement combien de mesures se terminent par 0 ou 5, sans verdict.
      </p>
      <p>
        Le tableau compte combien de fois l’équipe en cause était signalée en premier sur 1&nbsp;000 soirées
        simulées, avec six équipes et des scores inventés indépendants. La commande{' '}
        <code>npm run simulate</code> le réimprime.
      </p>
      <SimulationTable
        lang="fr"
        words={{
          defect: 'Défaut dans une équipe (6 équipes en tout)',
          children: 'enfants',
          rows: [
            'Arrondit 30\u00a0% des tailles à 0 ou 5',
            'Arrondit 50\u00a0% des tailles à 0 ou 5',
            'Arrondit toutes les tailles à 0 ou 5',
            'Erreur aléatoire sans arrondi (écart-type 1 ajouté au PTZ)',
          ],
        }}
      />
      <p>
        Sans erreur ajoutée, au moins une équipe était signalée en premier 27 à 38 soirées sur 1&nbsp;000. La
        dispersion aléatoire passe le plus souvent inaperçue. C’est le rôle de la fiche à l’aveugle : elle
        mêle les enfants hors limites à un dixième des autres, tirés au hasard, avec si possible au moins un
        enfant par grappe. Gardez le corrigé loin de l’équipe.
      </p>

      <h2>7. Taux et intervalles</h2>
      <p>
        Les taux utilisent la linéarisation de Taylor pour les sondages en grappes stratifiés, comme le paquet
        R <code>survey</code> avec <code>lonely.psu = &quot;adjust&quot;</code>. L’intervalle à 95&nbsp;%
        passe par la transformation logit : il ne peut descendre sous 0&nbsp;% ni dépasser 100&nbsp;%.
        L’ancien intervalle linéaire reste disponible et signalé comme tel. Les niveaux de santé publique
        suivent de Onis et al. 2019, tableau 1. Les seuils de PB de 115 et 125 mm valent de 6 à 59 mois.
        Vérifiez l’âge et votre protocole national.
      </p>

      <h2>8. L’expérience sur l’erreur de mesure et ses trois repères</h2>
      <p>
        Déplacer la pièce mobile ajoute aux tailles une erreur aléatoire inventée et recalcule l’émaciation.
        L’enquête enregistrée ne change jamais. Le nombre lu sur la règle est l’écart-type de cette erreur.
      </p>
      <p>
        Les repères à 0,06, 0,59 et 2,98 cm montrent ce que des équipes ont fait ailleurs. Ce sont la plus
        petite erreur entre observateurs (erreur technique de mesure, taille couchée ou debout), la moyenne et
        la plus grande parmi 21 équipes en formation en Éthiopie, chacune mesurant 16 enfants&nbsp;:{' '}
        <a href={TRAINING_STUDY.url} target="_blank" rel="noopener noreferrer">
          Moss et al. 2020, tableau 2
        </a>
        . Ils ne disent rien de vos équipes. Seule une seconde mesure peut montrer l’erreur d’une équipe.
      </p>

      <h2>9. Hors ligne et confidentialité</h2>
      <p>
        Votre fichier est lu dans cet onglet et nulle part ailleurs. Aucun enfant ne quitte votre appareil, et
        rien n’est gardé sauf la langue et vos choix de colonnes. C’est aussi pourquoi fermer l’onglet ferme
        l’enquête. Avant le terrain, ouvrez le site une fois avec une connexion, coupez-la et rechargez la
        page. Vider le stockage du navigateur supprime la copie hors ligne.
      </p>

      <h2>10. Code source et licence</h2>
      <p>
        Tout ce qui s’exécute ici peut être lu, modifié et transmis sous la licence GPL version 3&nbsp;:{' '}
        <a href={LINKS.source} target="_blank" rel="noopener noreferrer">
          code source
        </a>{' '}
        et{' '}
        <a href={LINKS.licence} target="_blank" rel="noopener noreferrer">
          texte de la licence
        </a>
        .
      </p>
    </>
  );
}
