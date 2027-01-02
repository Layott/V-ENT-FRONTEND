// The form of each of the eight games added after the first seven. Each edits the
// game's `config`; `clean` makes what was typed into what is saved.
import Bingo from './Bingo';
import CardTable from './CardTable';
import FindIt from './FindIt';
import FinishIt from './FinishIt';
import Imposter from './Imposter';
import Pairs from './Pairs';
import Predictions from './Predictions';
import ThisOrThat from './ThisOrThat';

const FORMS = {
  predictions: Predictions, this_or_that: ThisOrThat, finish_it: FinishIt, find_it: FindIt,
  pairs: Pairs, bingo: Bingo, imposter: Imposter, card_table: CardTable,
};

export default FORMS;
